package handlers

import (
	"strings"
	"testing"
)

func TestPhotoSortOrders(t *testing.T) {
	orders, err := photoSortOrders("taken:desc,filename:asc")
	if err != nil {
		t.Fatal(err)
	}
	if len(orders) != 3 || !strings.Contains(orders[0], "taken_at") ||
		!strings.Contains(orders[0], "DESC NULLS LAST") ||
		!strings.Contains(orders[1], "file_path") || orders[2] != "photos.id ASC" {
		t.Fatalf("unexpected sort order: %#v", orders)
	}
	for _, invalid := range []string{"filename:ASC", "filename:desc,filename:asc", "id:asc", "size:asc;DROP TABLE photos", "taken", ",size:asc"} {
		if _, err := photoSortOrders(invalid); err == nil {
			t.Errorf("accepted invalid sort %q", invalid)
		}
	}
}

func TestValidatePhotoFilename(t *testing.T) {
	for _, name := range []string{"photo.jpg", "holiday.JPG", "vacation photo.jpg"} {
		if err := validatePhotoFilename("old.jpg", name); err != nil {
			t.Errorf("rejected %q: %v", name, err)
		}
	}
	for _, name := range []string{"", "../photo.jpg", "dir\\photo.jpg", ".jpg ", "photo.png", ".", "..", " photo.jpg", "bad\x00.jpg"} {
		if err := validatePhotoFilename("old.jpg", name); err == nil {
			t.Errorf("accepted %q", name)
		}
	}
}
