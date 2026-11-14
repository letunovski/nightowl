package main

import (
	"flag"
	"log"
	"net/http"

	"github.com/nightowl-sh/nightowl/internal/api"
)

func main() {
	addr := flag.String("addr", ":8080", "listen address")
	flag.Parse()

	log.Printf("nightowl listening on %s", *addr)
	log.Fatal(http.ListenAndServe(*addr, api.NewMux()))
}
