// Command automate serves automate.nickdavenock.pro: the Astro build embedded in the binary.
//
// Two listeners: the site on -addr (what the gateway reaches) and -admin for /healthz and /metrics (what Prometheus and the
// kubelet reach), so metrics never face the internet.
package main

import (
	"context"
	"embed"
	"flag"
	"fmt"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"sync"
	"syscall"
	"time"
)

//go:embed all:dist
var embedded embed.FS

func embeddedSite() fs.FS {
	site, err := fs.Sub(embedded, "dist")
	if err != nil {
		panic(err) // only for an invalid path, and this one is fixed
	}
	return site
}

func main() {
	smoke := flag.Bool("smoke", false, "start the server on loopback, check that it answers correctly, and exit")
	addr := flag.String("addr", ":8080", "site listener")
	admin := flag.String("admin", ":9090", "health and metrics listener")
	alertmanager := flag.String("alertmanager", os.Getenv("ALERTMANAGER_URL"), "Alertmanager that takes the messages; without one none is sent")
	flag.Parse()

	if *smoke {
		if err := runSmoke(embeddedSite()); err != nil {
			fmt.Fprintln(os.Stderr, "smoke: FAIL:", err)
			os.Exit(1)
		}
		fmt.Println("smoke: ok")
		return
	}

	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if err := run(*addr, *admin, *alertmanager, logger); err != nil {
		logger.Error("the server failed", "err", err)
		os.Exit(1)
	}
}

func run(addr, admin, alertmanager string, logger *slog.Logger) error {
	app, err := newApp(embeddedSite(), alertmanager, logger)
	if err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	context.AfterFunc(ctx, stop) // a second signal ends the process at once

	site, err := net.Listen("tcp", addr)
	if err != nil {
		return fmt.Errorf("site listener: %w", err)
	}
	health, err := net.Listen("tcp", admin)
	if err != nil {
		return fmt.Errorf("admin listener: %w", err)
	}
	logger.Info("listening", "site", site.Addr().String(), "admin", health.Addr().String())
	return serve(ctx, endpoint{site, app.siteHandler()}, endpoint{health, app.adminHandler()})
}

type endpoint struct {
	listener net.Listener
	handler  http.Handler
}

// serve answers on every endpoint until ctx ends or a listener fails, whose error it returns. It then closes all the
// listeners at once and waits for the running requests. The kubelet ends a pod that is still running after its termination
// grace period.
func serve(ctx context.Context, endpoints ...endpoint) error {
	servers := make([]*http.Server, len(endpoints))
	ended := make(chan error, len(endpoints))
	for i, e := range endpoints {
		s := newServer(e.handler)
		servers[i] = s
		go func() { ended <- s.Serve(e.listener) }()
	}
	var err error
	running := len(endpoints)
	select {
	case <-ctx.Done():
	case err = <-ended:
		running--
	}
	var wg sync.WaitGroup
	for _, s := range servers {
		wg.Go(func() { _ = s.Shutdown(context.Background()) })
	}
	wg.Wait()
	// Shutdown knows only a listener whose Serve has begun. One that begins later closes it by itself, and then ends.
	for range running {
		<-ended
	}
	return err
}

// The limits keep a slow or idle client from holding a connection, with room for a phone on a poor network.
func newServer(h http.Handler) *http.Server {
	return &http.Server{
		Handler:           h,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       120 * time.Second,
		MaxHeaderBytes:    32 << 10,
	}
}
