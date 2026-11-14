package app

import (
	"crypto/rand"
	"encoding/hex"
)

// NewID makes short prefixed ids like grp_7f3a9c2e.
func NewID(prefix string) string {
	b := make([]byte, 8)
	rand.Read(b)
	return prefix + "_" + hex.EncodeToString(b)
}
