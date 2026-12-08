package gallery

import (
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"
)

var (
	jobsMu  sync.Mutex
	running = map[int64]jobInfo{}
	nextJob int64
)

type jobInfo struct {
	name    string
	started time.Time
}

func trackJob(name string) func() {
	jobsMu.Lock()
	nextJob++
	id := nextJob
	running[id] = jobInfo{name, time.Now()}
	jobsMu.Unlock()
	return func() {
		jobsMu.Lock()
		delete(running, id)
		jobsMu.Unlock()
	}
}

// Describe lists the running jobs with their start time and elapsed duration.
func Describe() string {
	jobsMu.Lock()
	defer jobsMu.Unlock()
	infos := make([]jobInfo, 0, len(running))
	for _, j := range running {
		infos = append(infos, j)
	}
	sort.Slice(infos, func(i, k int) bool { return infos[i].started.Before(infos[k].started) })
	parts := make([]string, 0, len(infos))
	for _, j := range infos {
		parts = append(parts, fmt.Sprintf("%s (started %s, running %s)", j.name, j.started.Format("15:04:05"), time.Since(j.started).Round(time.Second)))
	}
	if len(parts) == 0 {
		return "unknown operation"
	}
	return strings.Join(parts, "; ")
}
