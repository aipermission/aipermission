package connectors

import "fmt"

// IntegerBounds describes identities that must never be silently clamped.
type IntegerBounds struct{ Min, Max int64 }

func (b IntegerBounds) check(name string, n int64) error {
	if n < b.Min || n > b.Max {
		return fmt.Errorf("%s must be between %d and %d", name, b.Min, b.Max)
	}
	return nil
}

func TCPPortBounds() *IntegerBounds { return &IntegerBounds{Min: 1, Max: 65535} }

// TargetPort also validates legacy targets loaded without schema normalization.
func TargetPort(config map[string]any, fallback int) (int, error) {
	value, present := config["port"]
	if !present {
		return fallback, nil
	}
	n, ok := normalizeIntegerValue(value)
	if !ok {
		return 0, fmt.Errorf("port must be an integer")
	}
	if err := TCPPortBounds().check("port", n); err != nil {
		return 0, err
	}
	return int(n), nil
}
