package handlers

import (
	"fmt"
	"go-tagger/db"
	"go-tagger/gallery"
	"go-tagger/services"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

func InitGalleries() error {
	if err := db.Catalog.AutoMigrate(&gallery.Gallery{}); err != nil {
		return err
	}
	db.DB = nil
	return nil
}

func GalleryGuard(c *gin.Context) {
	gallery.Gate.RLock()
	defer gallery.Gate.RUnlock()
	if gallery.Active == "" {
		c.AbortWithStatusJSON(http.StatusConflict, gin.H{"error": "No gallery is loaded.", "gallery_changed": true})
		return
	}
	name, _ := url.PathUnescape(c.GetHeader("X-Gallery-Name"))
	if strings.HasPrefix(c.Request.URL.Path, "/api/") && name != gallery.Active {
		c.AbortWithStatusJSON(http.StatusConflict, gin.H{"error": "The active gallery changed. Reload the gallery.", "gallery_changed": true})
		return
	}
	c.Next()
}

func HandleListGalleries(c *gin.Context) {
	gallery.Gate.RLock()
	defer gallery.Gate.RUnlock()
	var galleries []gallery.Gallery
	if err := db.Catalog.Order("name").Find(&galleries).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not list galleries: " + err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"galleries": galleries, "active": gallery.Active})
}

func validateGallery(g *gallery.Gallery) error {
	g.Name = strings.TrimSpace(g.Name)
	if g.Name == "" || len(g.Name) > 63 || strings.ContainsRune(g.Name, 0) {
		return fmt.Errorf("gallery name must contain 1 to 63 bytes and no null characters")
	}
	for _, root := range []*string{&g.PhotoRoot, &g.ThumbnailRoot} {
		if !filepath.IsAbs(*root) {
			return fmt.Errorf("gallery paths must be absolute")
		}
		*root = filepath.Clean(*root)
	}
	info, err := os.Stat(g.PhotoRoot)
	if err != nil {
		return fmt.Errorf("photo path: %w", err)
	}
	if !info.IsDir() {
		return fmt.Errorf("photo path must be a directory")
	}
	if info, err := os.Stat(g.ThumbnailRoot); err == nil {
		if !info.IsDir() {
			return fmt.Errorf("thumbnail path must be a directory")
		}
	} else if !os.IsNotExist(err) {
		return fmt.Errorf("thumbnail path: %w", err)
	}
	return nil
}

func HandleCreateGallery(c *gin.Context) {
	var input gallery.Gallery
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid gallery details."})
		return
	}
	if err := validateGallery(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	gallery.Gate.Lock()
	defer gallery.Gate.Unlock()
	var count int64
	if err := db.Catalog.Model(&gallery.Gallery{}).Where("name = ?", input.Name).Count(&count).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	if count != 0 {
		c.JSON(http.StatusConflict, gin.H{"error": "A gallery with this name already exists."})
		return
	}
	database, err := db.OpenGallery(input.Name, true)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not open gallery database: " + err.Error()})
		return
	}
	conn, err := database.DB()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer conn.Close()
	if err := db.Catalog.Create(&input).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not save gallery: " + err.Error()})
		return
	}
	c.JSON(http.StatusCreated, input)
}

func HandleLoadGallery(c *gin.Context) {
	var input struct {
		Name string `json:"name"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid gallery name."})
		return
	}
	gallery.Gate.Lock()
	defer gallery.Gate.Unlock()
	if gallery.Busy() {
		c.JSON(http.StatusConflict, gin.H{"error": "A gallery operation is still running: " + gallery.Describe() + ". Try again when it finishes."})
		return
	}
	if gallery.Active != "" {
		c.JSON(http.StatusConflict, gin.H{"error": "Unload the current gallery first."})
		return
	}
	var selected gallery.Gallery
	if err := db.Catalog.First(&selected, "name = ?", input.Name).Error; err != nil {
		if err == gorm.ErrRecordNotFound {
			c.JSON(http.StatusNotFound, gin.H{"error": "Gallery not found."})
		} else {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		}
		return
	}
	if err := validateGallery(&selected); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	database, err := db.OpenGallery(selected.Name, false)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not open gallery: " + err.Error()})
		return
	}
	db.DB = database
	services.PhotoRoot, services.ThumbnailRoot = selected.PhotoRoot, selected.ThumbnailRoot
	gallery.Active = selected.Name
	services.ResetVideoDurationScan()
	services.StartVideoDurationScan()
	c.JSON(http.StatusOK, selected)
}

func HandleUnloadGallery(c *gin.Context) {
	gallery.Gate.Lock()
	defer gallery.Gate.Unlock()
	if gallery.Active == "" {
		c.JSON(http.StatusConflict, gin.H{"error": "No gallery is loaded."})
		return
	}
	name, _ := url.PathUnescape(c.GetHeader("X-Gallery-Name"))
	if name != gallery.Active {
		c.JSON(http.StatusConflict, gin.H{"error": "The active gallery changed.", "gallery_changed": true})
		return
	}
	if gallery.Busy() {
		c.JSON(http.StatusConflict, gin.H{"error": "A gallery operation is still running: " + gallery.Describe() + ". Try again when it finishes."})
		return
	}
	conn, err := db.DB.DB()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	if err := conn.Close(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not close gallery database: " + err.Error()})
		return
	}
	db.DB = nil
	services.PhotoRoot, services.ThumbnailRoot = "", ""
	gallery.Active = ""
	c.Status(http.StatusNoContent)
}

func HandleGalleryCover(c *gin.Context) {
	gallery.Gate.RLock()
	defer gallery.Gate.RUnlock()
	var selected gallery.Gallery
	if err := db.Catalog.First(&selected, "name = ?", c.Query("name")).Error; err != nil {
		if err == gorm.ErrRecordNotFound {
			c.Status(http.StatusNotFound)
		} else {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not find gallery: " + err.Error()})
		}
		return
	}
	dir, err := os.Open(selected.ThumbnailRoot)
	if err != nil {
		if os.IsNotExist(err) {
			c.Status(http.StatusNotFound)
		} else {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not read gallery thumbnails: " + err.Error()})
		}
		return
	}
	defer dir.Close()
	for {
		entries, err := dir.ReadDir(128)
		for _, entry := range entries {
			if entry.Type().IsRegular() && strings.HasSuffix(entry.Name(), ".jpg") && !strings.HasSuffix(entry.Name(), "_orig.jpg") {
				c.File(filepath.Join(selected.ThumbnailRoot, entry.Name()))
				return
			}
		}
		if err == io.EOF {
			c.Status(http.StatusNotFound)
			return
		}
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not read gallery thumbnails: " + err.Error()})
			return
		}
	}
}
