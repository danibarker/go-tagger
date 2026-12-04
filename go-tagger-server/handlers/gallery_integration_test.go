package handlers

import (
	"bytes"
	"encoding/json"
	"fmt"
	"go-tagger/db"
	"go-tagger/models"
	"go-tagger/services"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

func TestGallerySortingRenamingAndVideoDuration(t *testing.T) {
	dsn := os.Getenv("GO_TAGGER_TEST_POSTGRES")
	if dsn == "" {
		t.Skip("set GO_TAGGER_TEST_POSTGRES to run PostgreSQL integration tests")
	}
	admin, err := gorm.Open(postgres.Open(dsn), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	schema := fmt.Sprintf("go_tagger_test_%d", time.Now().UnixNano())
	if err := admin.Exec("CREATE SCHEMA " + schema).Error; err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := admin.Exec("DROP SCHEMA " + schema + " CASCADE").Error; err != nil {
			t.Errorf("cleanup schema: %v", err)
		}
	})
	testDB, err := gorm.Open(postgres.Open(dsn+" search_path="+schema), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	originalDB, originalRoot := db.DB, services.PhotoRoot
	db.DB = testDB
	services.PhotoRoot = t.TempDir()
	t.Cleanup(func() { db.DB, services.PhotoRoot = originalDB, originalRoot })
	if err := testDB.AutoMigrate(&models.Photo{}, &models.Tag{}, &models.Person{}); err != nil {
		t.Fatal(err)
	}
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.GET("/api/photos", HandleGetPhotos)
	router.GET("/api/photos/:hash", HandleGetPhotoByHash)
	router.PATCH("/api/photos/:hash/filename", HandleRenamePhoto)

	nature := models.Tag{Name: "nature"}
	snow := models.Tag{Name: "snow"}
	for _, tag := range []*models.Tag{&nature, &snow} {
		if err := testDB.Create(tag).Error; err != nil {
			t.Fatal(err)
		}
	}
	amy, zoe := models.Person{Name: "Amy"}, models.Person{Name: "Zoe"}
	for _, person := range []*models.Person{&amy, &zoe} {
		if err := testDB.Create(person).Error; err != nil {
			t.Fatal(err)
		}
	}
	photos := []models.Photo{
		{FilePath: "a.jpg", FileHash: "hash-a", FileType: "image", Width: 100, Height: 200, FileSize: 10, TakenAt: time.Date(2023, 1, 1, 0, 0, 0, 0, time.UTC), Tags: []models.Tag{nature}, People: []models.Person{zoe}},
		{FilePath: "b.jpg", FileHash: "hash-b", FileType: "image", Width: 50, Height: 100, FileSize: 20, TakenAt: time.Date(2020, 1, 1, 0, 0, 0, 0, time.UTC), Tags: []models.Tag{nature, snow}, People: []models.Person{amy}},
		{FilePath: "nested/c.jpg", FileHash: "hash-c", FileType: "image", Width: 200, Height: 200, FileSize: 30, TakenAt: time.Date(2020, 1, 1, 0, 0, 0, 0, time.UTC)},
	}
	for i := range photos {
		if err := os.MkdirAll(filepath.Dir(filepath.Join(services.PhotoRoot, photos[i].FilePath)), 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(services.PhotoRoot, photos[i].FilePath), []byte(photos[i].FileHash), 0600); err != nil {
			t.Fatal(err)
		}
		if err := testDB.Create(&photos[i]).Error; err != nil {
			t.Fatal(err)
		}
	}
	getIDs := func(query string) []uint {
		t.Helper()
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/photos?"+query, nil))
		if rec.Code != http.StatusOK {
			t.Fatalf("GET photos: %d %s", rec.Code, rec.Body.String())
		}
		var result struct {
			Data []models.Photo `json:"data"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil {
			t.Fatal(err)
		}
		var ids []uint
		for _, photo := range result.Data {
			ids = append(ids, photo.ID)
		}
		return ids
	}
	if ids := getIDs("page=1&limit=1&sort=taken:asc,filename:desc"); len(ids) != 1 || ids[0] != photos[2].ID {
		t.Fatalf("first sorted page: %v", ids)
	}
	if ids := getIDs("page=2&limit=1&sort=taken:asc,filename:desc"); len(ids) != 1 || ids[0] != photos[1].ID {
		t.Fatalf("second sorted page: %v", ids)
	}
	if ids := getIDs("page=1&limit=10&tags=nature,snow&tags_or_and=or&sort=tag_count:desc"); len(ids) != 2 || ids[0] != photos[1].ID || ids[1] != photos[0].ID {
		t.Fatalf("filtered tag-count sort: %v", ids)
	}
	if ids := getIDs("page=1&limit=10&sort=dimensions:asc"); len(ids) != 3 || ids[0] != photos[1].ID || ids[2] != photos[2].ID {
		t.Fatalf("dimension sort: %v", ids)
	}
	if ids := getIDs("page=1&limit=10&name=%5E%5Bab%5D%5C.jpg%24"); len(ids) != 2 || ids[0] != photos[0].ID || ids[1] != photos[1].ID {
		t.Fatalf("filename regex search: %v", ids)
	}
	if ids := getIDs("page=1&limit=10&sort=people:asc"); len(ids) != 3 || ids[0] != photos[1].ID || ids[1] != photos[0].ID || ids[2] != photos[2].ID {
		t.Fatalf("people sort: %v", ids)
	}
	if ids := getIDs("page=1&limit=10&sort=tags:asc"); len(ids) != 3 || ids[0] != photos[0].ID || ids[1] != photos[1].ID || ids[2] != photos[2].ID {
		t.Fatalf("subject tag sort: %v", ids)
	}
	if ids := getIDs("page=1&limit=10&people=Amy,Zoe&people_or_and=or&sort=size:desc"); len(ids) != 2 || ids[0] != photos[1].ID || ids[1] != photos[0].ID {
		t.Fatalf("filtered file-size sort: %v", ids)
	}
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/photos?page=1&limit=10&sort=unknown:asc", nil))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("invalid sort was not rejected: %d", rec.Code)
	}
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/photos?page=1&limit=10&name=%28", nil))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("invalid regex was not rejected: %d", rec.Code)
	}
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/photos/hash-c", nil))
	var detail models.Photo
	if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &detail) != nil || detail.FilePath != filepath.Join(services.PhotoRoot, "nested/c.jpg") {
		t.Fatalf("photo detail path: %d %s", rec.Code, rec.Body.String())
	}
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodPatch, "/api/photos/hash-c/filename", strings.NewReader(`{"filename":"renamed-c.jpg"}`)))
	var renameResult struct {
		FilePath string `json:"file_path"`
	}
	if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &renameResult) != nil || renameResult.FilePath != filepath.Join(services.PhotoRoot, "nested/renamed-c.jpg") {
		t.Fatalf("nested rename path: %d %s", rec.Code, rec.Body.String())
	}
	rename := func(name string) *httptest.ResponseRecorder {
		t.Helper()
		body, _ := json.Marshal(map[string]string{"filename": name})
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, httptest.NewRequest(http.MethodPatch, "/api/photos/hash-a/filename", bytes.NewReader(body)))
		return rec
	}
	if rec := rename("renamed.jpg"); rec.Code != http.StatusOK {
		t.Fatalf("rename: %d %s", rec.Code, rec.Body.String())
	}
	if _, err := os.Stat(filepath.Join(services.PhotoRoot, "a.jpg")); !os.IsNotExist(err) {
		t.Fatalf("old filename remains: %v", err)
	}
	if data, err := os.ReadFile(filepath.Join(services.PhotoRoot, "renamed.jpg")); err != nil || string(data) != "hash-a" {
		t.Fatalf("renamed file contents %q: %v", data, err)
	}
	if rec := rename("b.jpg"); rec.Code != http.StatusConflict {
		t.Fatalf("collision was not rejected: %d %s", rec.Code, rec.Body.String())
	}
	var renamed models.Photo
	if err := testDB.First(&renamed, photos[0].ID).Error; err != nil || renamed.FilePath != "renamed.jpg" {
		t.Fatalf("database filename %q: %v", renamed.FilePath, err)
	}
	if rec := rename("../bad.jpg"); rec.Code != http.StatusBadRequest {
		t.Fatalf("invalid filename was not rejected: %d", rec.Code)
	}

	ffmpeg, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("ffmpeg is required for the video duration integration test")
	}
	if _, err := exec.LookPath("exiftool"); err != nil {
		t.Skip("exiftool is required for the video duration integration test")
	}
	videoPath := filepath.Join(services.PhotoRoot, "video.mp4")
	cmd := exec.Command(ffmpeg, "-loglevel", "error", "-f", "lavfi", "-i", "color=c=black:s=32x32:r=1", "-t", "3", "-c:v", "mpeg4", videoPath)
	if output, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("create video: %v: %s", err, output)
	}
	video := models.Photo{FilePath: "video.mp4", FileHash: "hash-video", FileType: "video", Width: 32, Height: 32, DurationScanned: true}
	if err := testDB.Create(&video).Error; err != nil {
		t.Fatal(err)
	}
	services.StartVideoDurationScan()
	deadline := time.Now().Add(20 * time.Second)
	for services.VideoDurationScanStatus().Running && time.Now().Before(deadline) {
		time.Sleep(25 * time.Millisecond)
	}
	status := services.VideoDurationScanStatus()
	if status.Running || status.Error != "" {
		t.Fatalf("duration scan: %+v", status)
	}
	if err := testDB.First(&video, video.ID).Error; err != nil || !video.DurationScanned || video.VideoDuration == nil || *video.VideoDuration < 2.9 || *video.VideoDuration > 3.1 {
		t.Fatalf("video duration: %+v, %v", video.VideoDuration, err)
	}
	if ids := getIDs("page=1&limit=10&sort=duration:desc"); len(ids) != 4 || ids[0] != video.ID {
		t.Fatalf("video duration sort: %v", ids)
	}
	if strings.TrimSpace(renamed.FileHash) != "hash-a" {
		t.Fatal("rename changed file hash")
	}
}
