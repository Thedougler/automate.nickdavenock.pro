package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"html/template"
	"io"
	"log/slog"
	"mime"
	"net"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/prometheus/client_golang/prometheus"
)

// A message from the contact form becomes a short-lived alert in Alertmanager, the relay, whose route sends it to Nick's
// phone. The visitor reads that it was sent only once the relay has accepted it. What they typed goes to the relay and
// back to them, never to the log.

// What the visitor reads. A bot caught by the honeypot gets contactSent too, so it can't tell that it was caught. The page
// adds to contactSent when Nick answers, which only src/data/site.ts says.
const (
	contactSent       = "Thanks, your message is on its way."
	contactFailed     = "Your message didn't send. Please try again in a few minutes."
	contactTooFast    = "Give the form a moment, then send your message again."
	contactTooMany    = "That's a lot of messages in a short time. Please try again later."
	contactTooLong    = "Your message is too long to send. Go back and shorten it."
	contactUnreadable = "The form couldn't be read. Please try again."
)

const (
	// minFillTime is how long a person takes, at the least, to fill in the form, even with autofill.
	minFillTime = 2500 * time.Millisecond
	// maxContactBody holds 4,000 characters of four bytes each, which a form post writes in twelve, and the other fields.
	maxContactBody = 64 << 10
)

type contactInput struct {
	Name    string `json:"name"`
	Reach   string `json:"reach"` // a phone number or an email address
	Job     string `json:"job"`
	Website string `json:"website"` // the honeypot: people never see it, and bots fill it in
	Started int64  `json:"started"` // when the form appeared, in ms since the epoch, which only the script tells
}

type contactRelay struct {
	alertmanager string
	unsent       *template.Template // the form as the visitor left it, for a plain form post that wasn't sent
	client       *http.Client
	log          *slog.Logger
	messages     *prometheus.CounterVec
	limiter      *limiter
	now          func() time.Time
}

func newContactRelay(alertmanager string, unsent *template.Template, log *slog.Logger, messages *prometheus.CounterVec) *contactRelay {
	return &contactRelay{
		alertmanager: strings.TrimRight(alertmanager, "/"),
		unsent:       unsent,
		client: &http.Client{
			// The longest a visitor waits to read that the message didn't send. Alertmanager answered every post within 1 s
			// (256,000 in the 7 days to 2026-12-29, alertmanager_http_request_duration_seconds).
			Timeout: 5 * time.Second,
			// A redirect isn't acceptance. Following one turns the POST into a GET, whose 200 would pass for a delivery.
			// Context7: /golang/go, "Client CheckRedirect ErrUseLastResponse"
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		},
		log:      log,
		messages: messages,
		limiter:  newLimiter(3, 10*time.Minute, 15, time.Hour),
		now:      time.Now,
	}
}

// contactFields is the order in which the form asks, and in which problems are named.
var contactFields = []string{"name", "reach", "job"}

// The classes after \s are the spaces that a script's \s has and Go's lacks.
var emailAddress = regexp.MustCompile(`^[^\s\v\p{Z}\x{FEFF}@<>,;]+@([^\s\v\p{Z}\x{FEFF}@.<>,;]+\.)+[^\s\v\p{Z}\x{FEFF}@.<>,;]{2,}$`)

// tidy takes off the spaces around each value, and gives the job the line ends of a script: a browser posts a plain form
// with two characters for each.
func (in *contactInput) tidy() {
	in.Name, in.Reach = trim(in.Name), trim(in.Reach)
	in.Job = trim(strings.ReplaceAll(in.Job, "\r\n", "\n"))
}

// trim takes off what a script's trim() does, which includes the invisible byte order mark.
func trim(s string) string {
	return strings.TrimFunc(s, func(r rune) bool { return unicode.IsSpace(r) || r == '\uFEFF' })
}

// validate returns the problem of each field that has one. src/scripts/contact.ts has the same rules, and
// tests/contact-cases.json holds both to them.
func (in contactInput) validate() map[string]string {
	problems := map[string]string{}
	if in.Name == "" {
		problems["name"] = "Enter your name."
	} else if utf8.RuneCountInString(in.Name) > 120 {
		problems["name"] = "Shorten your name to 120 characters."
	}
	if problem := reachProblem(in.Reach); problem != "" {
		problems["reach"] = problem
	}
	if in.Job == "" {
		problems["job"] = "Tell me which job eats up your time."
	} else if utf8.RuneCountInString(in.Job) > 4000 {
		problems["job"] = "Shorten this to 4,000 characters."
	}
	return problems
}

// reachProblem takes what contains an @ for an email address, and anything else with a digit for a phone number.
func reachProblem(reach string) string {
	if strings.Contains(reach, "@") {
		if utf8.RuneCountInString(reach) > 254 || !emailAddress.MatchString(reach) {
			return "Enter an email address like name@example.com."
		}
		return ""
	}
	digits := 0
	for _, r := range reach {
		if r >= '0' && r <= '9' {
			digits++
		}
	}
	switch {
	case digits == 0:
		return "Enter a phone number or an email address."
	case digits < 10 || digits > 15:
		return "Enter a phone number of 10 to 15 digits, with its area code."
	case utf8.RuneCountInString(reach) > 40:
		return "Shorten your phone number to 40 characters."
	}
	return ""
}

// contactAnswer is what the visitor gets for one message.
type contactAnswer struct {
	status   int
	outcome  string
	message  string
	problems map[string]string
}

func (c *contactRelay) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxContactBody)
	in, isForm, err := decodeContact(r)
	var a contactAnswer
	var tooLarge *http.MaxBytesError
	switch {
	case errors.As(err, &tooLarge):
		a = contactAnswer{http.StatusRequestEntityTooLarge, "invalid", contactTooLong, nil}
	case err != nil:
		a = contactAnswer{http.StatusBadRequest, "invalid", contactUnreadable, nil}
	default:
		a = c.accept(r, in)
	}
	c.messages.WithLabelValues(a.outcome).Inc()

	w.Header().Set("Cache-Control", "no-store") // an answer can hold what the visitor typed
	switch {
	case !isForm:
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(a.status)
		_ = json.NewEncoder(w).Encode(map[string]any{"message": a.message, "problems": a.problems})
	case a.status == http.StatusOK:
		http.Redirect(w, r, "/sent/", http.StatusSeeOther)
	default:
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.WriteHeader(a.status)
		_ = c.unsent.Execute(w, unsentPage(in, a))
	}
}

func (c *contactRelay) accept(r *http.Request, in contactInput) contactAnswer {
	if in.Website != "" {
		return contactAnswer{http.StatusOK, "spam", contactSent, nil}
	}
	// Probably a bot, but autofill can be this fast, so say so. A start in the future is a visitor's clock that runs ahead.
	// It says nothing about speed, and refusing it would refuse every retry until the server's clock caught up.
	if elapsed := c.now().UnixMilli() - in.Started; in.Started > 0 && elapsed >= 0 && elapsed < minFillTime.Milliseconds() {
		return contactAnswer{http.StatusUnprocessableEntity, "too_fast", contactTooFast, nil}
	}
	in.tidy()
	if problems := in.validate(); len(problems) > 0 {
		var all []string
		for _, field := range contactFields {
			if p := problems[field]; p != "" {
				all = append(all, p)
			}
		}
		return contactAnswer{http.StatusUnprocessableEntity, "invalid", strings.Join(all, " "), problems}
	}
	if !c.limiter.allow(clientIP(r), c.now()) {
		return contactAnswer{http.StatusTooManyRequests, "rate_limited", contactTooMany, nil}
	}
	id := newID()
	if err := c.deliver(r.Context(), id, in); err != nil {
		c.log.Error("contact message not delivered", "id", id, "err", err)
		return contactAnswer{http.StatusServiceUnavailable, "delivery_failed", contactFailed, nil}
	}
	c.log.Info("contact message sent", "id", id)
	return contactAnswer{http.StatusOK, "sent", contactSent, nil}
}

// unsentPage fills in src/pages/unsent.astro. A visitor who can put it right isn't sent to the email address.
func unsentPage(in contactInput, a contactAnswer) any {
	return struct {
		Reason           string
		OfferEmail       bool
		Values, Problems map[string]string
	}{
		a.message, a.status != http.StatusUnprocessableEntity,
		map[string]string{"name": in.Name, "reach": in.Reach, "job": in.Job},
		a.problems,
	}
}

// parseUnsent reads the built page of a message that wasn't sent. It fills it in once, because html/template reports a
// value in a place it can't escape only then.
// Context7: /golang/go, "html/template escape on first Execute"
func parseUnsent(page []byte) (*template.Template, error) {
	t, err := template.New("unsent").Parse(string(page))
	if err == nil {
		err = t.Execute(io.Discard, unsentPage(contactInput{}, contactAnswer{}))
	}
	if err != nil {
		return nil, fmt.Errorf("the page of an unsent message: %w", err)
	}
	return t, nil
}

// decodeContact reads either kind of post into valid UTF-8, which splitText needs. JSON decoding already gives that.
func decodeContact(r *http.Request) (in contactInput, isForm bool, err error) {
	if mediaType, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); mediaType == "application/json" {
		err = json.NewDecoder(r.Body).Decode(&in)
		return in, false, err
	}
	if err := r.ParseForm(); err != nil {
		return in, true, err
	}
	text := func(field string) string { return strings.ToValidUTF8(r.PostForm.Get(field), "\uFFFD") }
	in.Name, in.Reach, in.Job, in.Website = text("name"), text("reach"), text("job"), text("website")
	return in, true, nil
}

type alertmanagerAlert struct {
	Labels      map[string]string `json:"labels"`
	Annotations map[string]string `json:"annotations"`
	StartsAt    time.Time         `json:"startsAt"`
	EndsAt      time.Time         `json:"endsAt"`
}

// ntfy, which takes an alert to Nick's phone, refuses a message of more than ntfyLimit bytes, and by then the visitor has
// read that it was sent. ntfyReserve is room for the number of a part, and for the alert route of Thedougler/homelab-ops,
// which puts a blank line after the summary and cuts what is over 4,000 bytes.
// Context7: /binwiederhier/ntfy, "message-size-limit"
const (
	ntfyLimit   = 4096
	ntfyReserve = 512
)

// deliver sends the message as one alert, or as numbered parts when it is too long for one. All parts go in one request,
// so Alertmanager accepts the whole message or none of it.
func (c *contactRelay) deliver(ctx context.Context, id string, in contactInput) error {
	if c.alertmanager == "" {
		return errors.New("no Alertmanager is configured")
	}
	summary := "automate.nickdavenock.pro: " + strings.Join(strings.Fields(in.Name), " ") + ", " + oneLine(in.Reach)
	now := c.now().UTC()
	parts := splitText(in.Job, ntfyLimit-ntfyReserve-len(summary))
	alerts := make([]alertmanagerAlert, len(parts))
	for i, part := range parts {
		partSummary, partID := summary, id
		if len(parts) > 1 {
			// The route sends one notification for each contact_id, in any order.
			partSummary = fmt.Sprintf("%s, part %d of %d", summary, i+1, len(parts))
			partID = fmt.Sprintf("%s-%d", id, i+1)
		}
		alerts[i] = alertmanagerAlert{
			Labels:      map[string]string{"alertname": "AutomateContact", "severity": "contact", "contact_id": partID},
			Annotations: map[string]string{"summary": partSummary, "description": part},
			StartsAt:    now,
			// The route sends it once. After this it expires by itself.
			EndsAt: now.Add(10 * time.Minute),
		}
	}
	body, err := json.Marshal(alerts)
	if err != nil {
		return fmt.Errorf("write the alert: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.alertmanager+"/api/v2/alerts", bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("address the relay: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	res, err := c.client.Do(req)
	if err != nil {
		return fmt.Errorf("reach the relay: %w", err)
	}
	defer res.Body.Close()
	if res.StatusCode/100 != 2 {
		return fmt.Errorf("the relay answered %d", res.StatusCode) // not its text, which could repeat the message
	}
	return nil
}

// splitText cuts valid UTF-8 into parts of at most size bytes that join up to s again. It cuts after a space or a line
// break when the second half of a part has one, and never inside a character.
func splitText(s string, size int) []string {
	var parts []string
	for len(s) > size {
		cut := size
		for !utf8.RuneStart(s[cut]) {
			cut--
		}
		if i := strings.LastIndexAny(s[:cut], " \n"); i >= size/2 {
			cut = i + 1
		}
		parts = append(parts, s[:cut])
		s = s[cut:]
	}
	return append(parts, s)
}

// oneLine keeps a value as it was typed, on one line.
func oneLine(s string) string {
	return strings.Map(func(r rune) rune {
		if unicode.IsControl(r) {
			return ' '
		}
		return r
	}, s)
}

func newID() string {
	b := make([]byte, 6)
	_, _ = rand.Read(b) // never fails: it ends the program instead
	return hex.EncodeToString(b)
}

// clientIP is the visitor's address: Cloudflare's header for the internet, the gateway's for the home network.
func clientIP(r *http.Request) string {
	first, _, _ := strings.Cut(r.Header.Get("X-Forwarded-For"), ",")
	for _, ip := range []string{r.Header.Get("Cf-Connecting-Ip"), first} {
		if ip = strings.TrimSpace(ip); net.ParseIP(ip) != nil {
			return ip
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// limiter allows `perKey` events for each key within `keyWindow`, and `global` events in all within `globalWindow`, which
// also bounds how many keys it holds.
type limiter struct {
	mu                      sync.Mutex
	perKey, global          int
	keyWindow, globalWindow time.Duration
	byKey                   map[string][]time.Time
	all                     []time.Time
}

func newLimiter(perKey int, keyWindow time.Duration, global int, globalWindow time.Duration) *limiter {
	return &limiter{perKey: perKey, keyWindow: keyWindow, global: global, globalWindow: globalWindow, byKey: map[string][]time.Time{}}
}

func prune(times []time.Time, cutoff time.Time) []time.Time {
	i := 0
	for i < len(times) && times[i].Before(cutoff) {
		i++
	}
	return times[i:]
}

func (l *limiter) allow(key string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.all = prune(l.all, now.Add(-l.globalWindow))
	for k, times := range l.byKey {
		if times = prune(times, now.Add(-l.keyWindow)); len(times) == 0 {
			delete(l.byKey, k)
		} else {
			l.byKey[k] = times
		}
	}
	if len(l.all) >= l.global || len(l.byKey[key]) >= l.perKey {
		return false
	}
	l.all = append(l.all, now)
	l.byKey[key] = append(l.byKey[key], now)
	return true
}
