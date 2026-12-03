package handlers

import (
	"fmt"
	"strings"
)

var photoSortExpressions = map[string]string{
	"added":      "photos.created_at",
	"taken":      "NULLIF(photos.taken_at, '0001-01-01 00:00:00+00'::timestamptz)",
	"people":     "(SELECT string_agg(lower(p.name), ', ' ORDER BY lower(p.name)) FROM photo_people pp JOIN people p ON p.id = pp.person_id WHERE pp.photo_id = photos.id)",
	"tags":       "(SELECT string_agg(lower(t.name), ', ' ORDER BY lower(t.name)) FROM photo_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.photo_id = photos.id)",
	"dimensions": "(NULLIF(photos.width, 0)::bigint * NULLIF(photos.height, 0)::bigint)",
	"size":       "photos.file_size",
	"duration":   "photos.video_duration",
	"tag_count":  "(SELECT count(*) FROM photo_tags pt WHERE pt.photo_id = photos.id)",
	"filename":   "lower(regexp_replace(photos.file_path, '^.*/', ''))",
}

func photoSortOrders(value string) ([]string, error) {
	if value == "" {
		return []string{"photos.id ASC"}, nil
	}
	var result []string
	seen := make(map[string]bool)
	for _, item := range strings.Split(value, ",") {
		parts := strings.Split(item, ":")
		if len(parts) != 2 || seen[parts[0]] {
			return nil, fmt.Errorf("invalid sort criterion %q", item)
		}
		expression, ok := photoSortExpressions[parts[0]]
		if !ok || (parts[1] != "asc" && parts[1] != "desc") {
			return nil, fmt.Errorf("invalid sort criterion %q", item)
		}
		seen[parts[0]] = true
		result = append(result, expression+" "+strings.ToUpper(parts[1])+" NULLS LAST")
	}
	return append(result, "photos.id ASC"), nil
}
