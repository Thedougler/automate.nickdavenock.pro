package main

import (
	"io/fs"
	"log/slog"
	"net/http"

	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/collectors"
	"github.com/prometheus/client_golang/prometheus/promhttp"
)

type app struct {
	site    *staticSite
	metrics *metrics
	reg     *prometheus.Registry
	contact *contactRelay
	rum     *rumCollector
}

// newApp builds the server from a build of the site and the address of Alertmanager. Without one no message is sent.
func newApp(site fs.FS, alertmanager string, log *slog.Logger) (*app, error) {
	s, err := loadSite(site)
	if err != nil {
		return nil, err
	}
	unsent, err := parseUnsent(s.unsent)
	if err != nil {
		return nil, err
	}
	// Context7: /prometheus/client_golang, "collectors.NewGoCollector custom registry"
	reg := prometheus.NewRegistry()
	reg.MustRegister(collectors.NewGoCollector(), collectors.NewProcessCollector(collectors.ProcessCollectorOpts{}))
	m := newMetrics(reg)
	contact := newContactRelay(alertmanager, unsent, log, m.contact)
	return &app{site: s, metrics: m, reg: reg, contact: contact, rum: newRUM(m)}, nil
}

// contentSecurityPolicy allows only this origin, and no inline script (the build emits none). The build inlines its styles.
const contentSecurityPolicy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
	"img-src 'self' data:; font-src 'self'; connect-src 'self'; " +
	"worker-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", contentSecurityPolicy)
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()")
		h.Set("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
		h.Set("Cross-Origin-Opener-Policy", "same-origin")
		next.ServeHTTP(w, r)
	})
}

func (a *app) siteHandler() http.Handler {
	mux := http.NewServeMux()
	mux.Handle("POST /api/contact", a.contact)
	mux.Handle("POST /api/rum", a.rum)
	mux.Handle("/", a.site)
	return a.metrics.instrument(securityHeaders(mux))
}

func (a *app) adminHandler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) { _, _ = w.Write([]byte("ok\n")) })
	mux.Handle("GET /metrics", promhttp.HandlerFor(a.reg, promhttp.HandlerOpts{Registry: a.reg}))
	return mux
}
