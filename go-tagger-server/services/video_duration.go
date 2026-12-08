package services

import (
	"fmt"
	"go-tagger/db"
	"go-tagger/gallery"
	"go-tagger/models"
	"log"
	"math"
	"sync"

	"github.com/barasher/go-exiftool"
)

type VideoDurationStatus struct {
	Running bool   `json:"running"`
	Error   string `json:"error,omitempty"`
}

var durationScan struct {
	sync.Mutex
	status             VideoDurationStatus
	again              bool
	initialScanStarted bool
}

func VideoDurationScanStatus() VideoDurationStatus {
	durationScan.Lock()
	defer durationScan.Unlock()
	return durationScan.status
}

func ResetVideoDurationScan() {
	durationScan.Lock()
	defer durationScan.Unlock()
	durationScan.status = VideoDurationStatus{}
	durationScan.again = false
	durationScan.initialScanStarted = false
}

func StartVideoDurationScan() {
	durationScan.Lock()
	if durationScan.status.Running {
		durationScan.again = true
		durationScan.Unlock()
		return
	}
	durationScan.status = VideoDurationStatus{Running: true}
	recheckMissing := !durationScan.initialScanStarted
	durationScan.initialScanStarted = true
	durationScan.Unlock()

	done := gallery.StartJob("scanning video durations")
	go func() {
		defer done()
		for {
			err := scanVideoDurations(recheckMissing)
			durationScan.Lock()
			if err != nil {
				log.Printf("Video duration scan failed: %v", err)
				durationScan.status = VideoDurationStatus{Error: err.Error()}
				if recheckMissing {
					durationScan.initialScanStarted = false
				}
			} else if durationScan.again {
				recheckMissing = false
				durationScan.again = false
				durationScan.Unlock()
				continue
			} else {
				durationScan.status = VideoDurationStatus{}
			}
			durationScan.again = false
			durationScan.Unlock()
			return
		}
	}()
}

func scanVideoDurations(recheckMissing bool) error {
	condition := "duration_scanned = ?"
	if recheckMissing {
		condition = "(duration_scanned = ? OR video_duration IS NULL)"
	}
	var count int64
	if err := db.DB.Model(&models.Photo{}).Where("file_type = ? AND "+condition, "video", false).Count(&count).Error; err != nil {
		return err
	}
	if count == 0 {
		return nil
	}
	et, err := exiftool.NewExiftool(exiftool.NoPrintConversion(), exiftool.Api("LargeFileSupport=1"), exiftool.Buffer(make([]byte, 64*1024), 100*1024*1024))
	if err != nil {
		return fmt.Errorf("start ExifTool: %w", err)
	}
	defer func() {
		if err := et.Close(); err != nil {
			log.Printf("Could not close video metadata reader: %v", err)
		}
	}()

	var lastID uint
	failures := 0
	for {
		var photos []models.Photo
		if err := db.DB.Select("id", "file_path").Where("file_type = ? AND "+condition+" AND id > ?", "video", false, lastID).Order("id ASC").Limit(100).Find(&photos).Error; err != nil {
			return err
		}
		if len(photos) == 0 {
			break
		}
		paths := make([]string, len(photos))
		for i, photo := range photos {
			paths[i] = ResolvePhotoPath(photo.FilePath)
		}
		metadata := et.ExtractMetadata(paths...)
		for i, photo := range photos {
			lastID = photo.ID
			if metadata[i].Err != nil {
				log.Printf("Cannot read video duration for %s: %v", photo.FilePath, metadata[i].Err)
				failures++
				continue
			}
			var duration *float64
			if _, found := metadata[i].Fields["Duration"]; found {
				value, err := metadata[i].GetFloat("Duration")
				if err != nil || math.IsNaN(value) || math.IsInf(value, 0) || value < 0 {
					log.Printf("Invalid video duration for %s: %v", photo.FilePath, err)
					failures++
					continue
				}
				duration = &value
			}
			result := db.DB.Model(&models.Photo{}).Where("id = ? AND file_path = ?", photo.ID, photo.FilePath).
				UpdateColumns(map[string]interface{}{"video_duration": duration, "duration_scanned": true})
			if result.Error != nil {
				return result.Error
			}
			if result.RowsAffected == 0 {
				log.Printf("Video path changed during duration scan: %s", photo.FilePath)
				failures++
			}
		}
	}
	if failures > 0 {
		return fmt.Errorf("could not read duration for %d video(s); check server logs", failures)
	}
	return nil
}
