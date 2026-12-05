package gallery

import (
	"sync"
	"sync/atomic"
)

// Gate protects the active database and paths for the duration of a request.
var Gate sync.RWMutex
var Active string
var jobs atomic.Int64

// StartJob must be called before a request releases Gate.
func StartJob() func() {
	jobs.Add(1)
	return func() { jobs.Add(-1) }
}

func Busy() bool { return jobs.Load() != 0 }

type Gallery struct {
	Name          string `json:"name" gorm:"primaryKey"`
	PhotoRoot     string `json:"photo_root"`
	ThumbnailRoot string `json:"thumbnail_root"`
}
