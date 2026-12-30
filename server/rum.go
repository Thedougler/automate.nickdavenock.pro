package main

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"
)

// Real user monitoring (RUM). A visitor's browser posts one page view and its Core Web Vitals, which become metrics.
// Nothing is kept about a visitor. They are counted by a hash of their address and browser, salted with a random value that
// is replaced every day (UTC). Yesterday's hashes can't be linked to today's, and no cookie is needed.

type rumReport struct {
	Kind     string   `json:"kind"`
	Referrer string   `json:"referrer"`
	Width    float64  `json:"width"`
	Name     string   `json:"name"`
	Value    *float64 `json:"value"` // 0 is a good layout shift, and nothing is no measurement
	Rating   string   `json:"rating"`
}

type rumCollector struct {
	m   *metrics
	now func() time.Time

	mu        sync.Mutex
	day       string
	salt      [16]byte
	seen      map[[16]byte]struct{}
	referrers map[string]struct{}
}

const (
	maxReport    = 4 << 10 // many times the longest that the page sends
	maxVisitors  = 200_000 // of one day: some 8 MB. Later ones aren't counted
	maxReferrers = 40
)

func newRUM(m *metrics) *rumCollector {
	return &rumCollector{m: m, now: time.Now, seen: map[[16]byte]struct{}{}, referrers: map[string]struct{}{}}
}

var (
	hostName = regexp.MustCompile(`^([a-z0-9-]+\.)+[a-z0-9-]+$`)
	// An address, or the name that an internet provider makes of one. It could be a visitor's.
	address     = regexp.MustCompile(`\d+([.-]\d+){3}`)
	countryCode = regexp.MustCompile(`^[A-Z]{2}$`)
	vitalNames  = map[string]bool{"LCP": true, "FCP": true, "TTFB": true, "INP": true, "CLS": true}
	ratings     = map[string]bool{"good": true, "needs-improvement": true, "poor": true}
)

func device(width float64) string {
	switch {
	case width <= 0:
		return "unknown"
	case width < 640:
		return "phone"
	case width < 1024:
		return "tablet"
	default:
		return "desktop"
	}
}

func (c *rumCollector) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	var report rumReport
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxReport))
	if err != nil || json.Unmarshal(body, &report) != nil || !c.record(report, r) {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// record counts a report, and says whether it made sense.
func (c *rumCollector) record(report rumReport, r *http.Request) bool {
	dev := device(report.Width)
	switch report.Kind {
	case "view":
		country := r.Header.Get("Cf-Ipcountry")
		if !countryCode.MatchString(country) {
			country = "unknown"
		}
		c.m.pageViews.WithLabelValues(c.referrer(report.Referrer), country, dev).Inc()
		c.countVisitor(clientIP(r), r.UserAgent())
		return true
	case "vital":
		if !vitalNames[report.Name] || !ratings[report.Rating] || report.Value == nil || *report.Value < 0 || *report.Value > 120_000 {
			return false
		}
		c.m.vitalRating.WithLabelValues(report.Name, report.Rating, dev).Inc()
		if report.Name == "CLS" {
			c.m.vitalCLS.WithLabelValues(dev).Observe(*report.Value)
		} else {
			c.m.vitalSeconds.WithLabelValues(report.Name, dev).Observe(*report.Value / 1000)
		}
		return true
	}
	return false
}

// referrer is the label of the site a visitor came from. It keeps the names of the first maxReferrers sites, and calls the
// others "other".
func (c *rumCollector) referrer(host string) string {
	if host == "" {
		return "direct"
	}
	host = strings.TrimPrefix(strings.ToLower(host), "www.")
	if len(host) > 253 || !hostName.MatchString(host) || address.MatchString(host) {
		return "other"
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if _, known := c.referrers[host]; !known {
		if len(c.referrers) >= maxReferrers {
			return "other"
		}
		c.referrers[host] = struct{}{}
	}
	return host
}

func (c *rumCollector) countVisitor(address, browser string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if day := c.now().UTC().Format(time.DateOnly); day != c.day {
		c.day = day
		_, _ = rand.Read(c.salt[:]) // never fails: it ends the program instead
		clear(c.seen)
	}
	if len(c.seen) >= maxVisitors {
		return
	}
	sum := sha256.Sum256([]byte(string(c.salt[:]) + address + "\n" + browser))
	c.seen[[16]byte(sum[:16])] = struct{}{}
	c.m.visitorsToday.Set(float64(len(c.seen)))
}
