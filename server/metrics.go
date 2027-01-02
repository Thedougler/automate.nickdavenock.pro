package main

import (
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/prometheus/client_golang/prometheus"
)

type metrics struct {
	requests      *prometheus.CounterVec
	duration      *prometheus.HistogramVec
	contact       *prometheus.CounterVec
	pageViews     *prometheus.CounterVec
	visitorsToday prometheus.Gauge
	vitalSeconds  *prometheus.HistogramVec
	vitalCLS      *prometheus.HistogramVec
	vitalRating   *prometheus.CounterVec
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
		pageViews: prometheus.NewCounterVec(prometheus.CounterOpts{
			Name: "automate_page_views_total", Help: "Page views reported by visitors' browsers.",
		}, []string{"referrer", "country", "device"}),
		visitorsToday: prometheus.NewGauge(prometheus.GaugeOpts{
			Name: "automate_visitors_today", Help: "Distinct visitors since midnight UTC, counted without cookies.",
		}),
		vitalSeconds: prometheus.NewHistogramVec(prometheus.HistogramOpts{
			Name: "automate_web_vital_seconds", Help: "Web Vitals measured in visitors' browsers (LCP, FCP, TTFB, INP).",
			Buckets: []float64{0.05, 0.1, 0.2, 0.3, 0.5, 0.8, 1, 1.2, 1.8, 2.5, 3, 4, 6, 10},
		}, []string{"name", "device"}),
		vitalCLS: prometheus.NewHistogramVec(prometheus.HistogramOpts{
			Name: "automate_web_vital_cls", Help: "Cumulative Layout Shift measured in visitors' browsers.",
			Buckets: []float64{0.01, 0.025, 0.05, 0.1, 0.15, 0.25, 0.5, 1},
		}, []string{"device"}),
		vitalRating: prometheus.NewCounterVec(prometheus.CounterOpts{
			Name: "automate_web_vital_ratings_total", Help: "Web Vitals by rating (good, needs-improvement, poor).",
		}, []string{"name", "rating", "device"}),
	}
	reg.MustRegister(m.requests, m.duration, m.contact, m.pageViews, m.visitorsToday, m.vitalSeconds, m.vitalCLS, m.vitalRating)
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
	case path == "/" || path == "/index.html" || path == "/pricing/":
		return "page"
	case strings.HasPrefix(path, "/_astro/"):
		return "asset"
	case path == "/api/contact":
		return "contact"
	case path == "/api/rum":
		return "rum"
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
