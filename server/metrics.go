package main

import (
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/prometheus/client_golang/prometheus"
)

type metrics struct {
	requests *prometheus.CounterVec
	duration *prometheus.HistogramVec
	contact  *prometheus.CounterVec
}

func newMetrics(reg prometheus.Registerer) *metrics {
	m := &metrics{
		requests: prometheus.NewCounterVec(prometheus.CounterOpts{
			Name: "automate_http_requests_total", Help: "HTTP requests served, by route group and status code.",
		}, []string{"route", "code"}),
		duration: prometheus.NewHistogramVec(prometheus.HistogramOpts{
			Name: "automate_http_request_duration_seconds", Help: "Server time per request, by route group.",
			Buckets: []float64{0.0001, 0.00025, 0.0005, 0.001, 0.0025, 0.005, 0.01, 0.025, 0.1, 0.5, 2},
		}, []string{"route"}),
		contact: prometheus.NewCounterVec(prometheus.CounterOpts{
			Name: "automate_contact_messages_total", Help: "Messages from the contact form, by outcome.",
		}, []string{"outcome"}),
	}
	reg.MustRegister(m.requests, m.duration, m.contact)
	return m
}

type statusRecorder struct {
	http.ResponseWriter
	code int
}

func (s *statusRecorder) WriteHeader(code int) { s.code = code; s.ResponseWriter.WriteHeader(code) }

// routeGroup keeps the number of label values fixed: whatever paths scanners ask for are "other".
func routeGroup(path string) string {
	switch {
	case path == "/" || path == "/index.html":
		return "page"
	case strings.HasPrefix(path, "/_astro/"):
		return "asset"
	case path == "/api/contact":
		return "contact"
	default:
		return "other"
	}
}

func (m *metrics) instrument(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		rec := &statusRecorder{ResponseWriter: w, code: http.StatusOK}
		next.ServeHTTP(rec, r)
		group := routeGroup(r.URL.Path)
		m.requests.WithLabelValues(group, strconv.Itoa(rec.code)).Inc()
		m.duration.WithLabelValues(group).Observe(time.Since(start).Seconds())
	})
}
