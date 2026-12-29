package main

import (
	"bytes"
	"compress/gzip"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
)

// runSmoke is the image's own test, run by the Dockerfile's smoke stage inside the final image: it serves the
// embedded site on loopback and checks the things a broken build would get wrong.
func runSmoke(site fs.FS) error {
	app, err := newApp(site, "", slog.New(slog.DiscardHandler))
	if err != nil {
		return err
	}
	srv := httptest.NewServer(app.siteHandler())
	defer srv.Close()
	admin := httptest.NewServer(app.adminHandler())
	defer admin.Close()

	checks := []struct {
		name, url, encoding string // the encoding asked for, which the answer has to have
		status              int
		contains            string
	}{
		{"home page", srv.URL + "/", "", 200, "Never think about that job again"},
		{"home page, brotli", srv.URL + "/", "br", 200, ""},
		{"home page, gzip", srv.URL + "/", "gzip", 200, ""},
		{"sent page", srv.URL + "/sent/", "", 200, "your message is on its way"},
		{"404 page", srv.URL + "/no-such-page", "", 404, `href="/"`},
		{"health", admin.URL + "/healthz", "", 200, "ok"},
		{"metrics", admin.URL + "/metrics", "", 200, "automate_http_requests_total"},
	}
	var page []byte // the home page as it was before compression
	for _, c := range checks {
		req, err := http.NewRequest(http.MethodGet, c.url, nil)
		if err != nil {
			return fmt.Errorf("%s: %w", c.name, err)
		}
		// Named even when empty, or the transport asks for gzip itself and hides it.
		req.Header.Set("Accept-Encoding", c.encoding)
		res, err := http.DefaultTransport.RoundTrip(req)
		if err != nil {
			return fmt.Errorf("%s: %w", c.name, err)
		}
		body, err := io.ReadAll(res.Body)
		res.Body.Close()
		if err != nil {
			return fmt.Errorf("%s: %w", c.name, err)
		}
		if res.StatusCode != c.status {
			return fmt.Errorf("%s: status %d, want %d", c.name, res.StatusCode, c.status)
		}
		if got := res.Header.Get("Content-Encoding"); got != c.encoding {
			return fmt.Errorf("%s: encoding %q, want %q", c.name, got, c.encoding)
		}
		switch c.encoding {
		case "gzip":
			if body, err = gunzip(body); err != nil || !bytes.Equal(body, page) {
				return fmt.Errorf("%s: it doesn't unpack to the home page (%v)", c.name, err)
			}
		case "br":
			// Go can't unpack Brotli. The browser tests do.
			if len(body) == 0 || len(body) >= len(page) {
				return fmt.Errorf("%s: %d bytes, for a page of %d", c.name, len(body), len(page))
			}
		}
		if page == nil {
			page = body
		}
		if !strings.Contains(string(body), c.contains) {
			return fmt.Errorf("%s: body lacks %q", c.name, c.contains)
		}
	}
	return nil
}

func gunzip(data []byte) ([]byte, error) {
	r, err := gzip.NewReader(bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	return io.ReadAll(r)
}
