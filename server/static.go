package main

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io/fs"
	"mime"
	"net/http"
	"path"
	"strconv"
	"strings"
)

// asset is one file of the build held in memory with its precompressed variants.
type asset struct {
	raw, br, gz []byte
	contentType string
	hash        string
	immutable   bool
}

type staticSite struct {
	files    map[string]*asset
	notFound *asset
	unsent   []byte // a template, which the server fills in and never serves as it is
}

func loadSite(site fs.FS) (*staticSite, error) {
	s := &staticSite{files: map[string]*asset{}}
	err := fs.WalkDir(site, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || strings.HasSuffix(p, ".br") || strings.HasSuffix(p, ".gz") {
			return err
		}
		raw, err := fs.ReadFile(site, p)
		if err != nil {
			return err
		}
		sum := sha256.Sum256(raw)
		a := &asset{
			raw:         raw,
			contentType: contentType(p),
			hash:        hex.EncodeToString(sum[:8]),
			immutable:   strings.HasPrefix(p, "_astro/"),
		}
		a.br, _ = fs.ReadFile(site, p+".br")
		a.gz, _ = fs.ReadFile(site, p+".gz")
		s.files["/"+p] = a
		return nil
	})
	if err != nil {
		return nil, err
	}
	if s.notFound = s.files["/404.html"]; s.notFound == nil {
		return nil, errors.New("the build has no 404.html")
	}
	unsent := s.files["/unsent/index.html"]
	if unsent == nil {
		return nil, errors.New("the build has no unsent/index.html")
	}
	s.unsent = unsent.raw
	delete(s.files, "/unsent/index.html")
	return s, nil
}

func contentType(p string) string {
	switch path.Ext(p) {
	case ".mjs", ".js":
		return "text/javascript; charset=utf-8"
	case ".webmanifest":
		return "application/manifest+json"
	}
	if t := mime.TypeByExtension(path.Ext(p)); t != "" {
		return t
	}
	return "application/octet-stream"
}

// resolve maps a URL path to a file: "/" and "/x/" to their index.html, "/x" to "/x/index.html" when that exists.
func (s *staticSite) resolve(urlPath string) *asset {
	clean := path.Clean("/" + urlPath)
	if a, ok := s.files[clean]; ok && clean != "/" {
		return a
	}
	if a, ok := s.files[strings.TrimSuffix(clean, "/")+"/index.html"]; ok {
		return a
	}
	return nil
}

func (s *staticSite) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	a, status := s.resolve(r.URL.Path), http.StatusOK
	if a == nil {
		a, status = s.notFound, http.StatusNotFound
	}
	h := w.Header()
	h.Set("Content-Type", a.contentType)
	h.Set("Vary", "Accept-Encoding")
	switch {
	case status != http.StatusOK:
		h.Set("Cache-Control", "no-store")
	case a.immutable:
		h.Set("Cache-Control", "public, max-age=31536000, immutable")
	case strings.HasPrefix(a.contentType, "text/html"):
		h.Set("Cache-Control", "public, max-age=0, must-revalidate")
	default:
		h.Set("Cache-Control", "public, max-age=3600")
	}
	body, etag := a.raw, a.hash
	switch enc := r.Header.Get("Accept-Encoding"); {
	case a.br != nil && acceptsEncoding(enc, "br"):
		h.Set("Content-Encoding", "br")
		body, etag = a.br, a.hash+"-br"
	case a.gz != nil && acceptsEncoding(enc, "gzip"):
		h.Set("Content-Encoding", "gzip")
		body, etag = a.gz, a.hash+"-gzip"
	}
	// Each encoding has its own (RFC 9110, 8.8.3).
	etag = `"` + etag + `"`
	h.Set("ETag", etag)
	if status == http.StatusOK && r.Header.Get("If-None-Match") == etag {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	h.Set("Content-Length", strconv.Itoa(len(body)))
	w.WriteHeader(status)
	if r.Method != http.MethodHead {
		_, _ = w.Write(body)
	}
}

// acceptsEncoding reports whether an Accept-Encoding header allows the coding (q=0 refuses it).
func acceptsEncoding(header, coding string) bool {
	for _, part := range strings.Split(header, ",") {
		name, params, _ := strings.Cut(strings.TrimSpace(part), ";")
		if !strings.EqualFold(strings.TrimSpace(name), coding) {
			continue
		}
		params = strings.ReplaceAll(params, " ", "")
		return params != "q=0" && params != "q=0.0" && params != "q=0.00" && params != "q=0.000"
	}
	return false
}
