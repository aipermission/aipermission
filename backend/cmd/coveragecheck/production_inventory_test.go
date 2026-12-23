//go:build linux && cgo

package main

import "testing"

func TestProductionOwnersHaveExplicitCoverageFloors(t *testing.T) {
	t.Chdir("../..")
	policy, err := readCoveragePolicy("../maintenance-policy.json")
	if err != nil {
		t.Fatal(err)
	}
	packages, err := listProductionPackages()
	if err != nil {
		t.Fatal(err)
	}
	for path, files := range packages {
		if policy.neutralPackages[path] || !packageHasExecutableFiles(files) {
			continue
		}
		if _, excluded := policy.excludedPackages[path]; excluded {
			continue
		}
		if _, measured := policy.floors[path]; !measured {
			t.Errorf("executable owner %s needs a measured coverage floor before full verification", path)
		}
	}
}
