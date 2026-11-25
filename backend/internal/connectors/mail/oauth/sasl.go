package mailoauth

import (
	"encoding/base64"
	"errors"
	"strings"

	"github.com/emersion/go-sasl"
)

type saslClient struct {
	username, token string
	challenged      bool
}

func NewSASL(username, token string, register func(...string)) sasl.Client {
	wire := "user=" + username + "\x01auth=Bearer " + token + "\x01\x01"
	if register != nil {
		register(token, wire, base64.StdEncoding.EncodeToString([]byte(wire)))
	}
	return &saslClient{username: username, token: token}
}

func (auth *saslClient) Start() (string, []byte, error) {
	if auth.username == "" || auth.token == "" || strings.ContainsAny(auth.username+auth.token, "\x00\x01\r\n") {
		return "", nil, errors.New("invalid OAuth authentication value")
	}
	return "XOAUTH2", []byte("user=" + auth.username + "\x01auth=Bearer " + auth.token + "\x01\x01"), nil
}

func (auth *saslClient) Next(_ []byte) ([]byte, error) {
	if auth.challenged {
		return nil, errors.New("OAuth authentication failed")
	}
	auth.challenged = true
	return []byte{}, nil
}
