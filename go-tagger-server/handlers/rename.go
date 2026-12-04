package handlers

import (
	"errors"
	"fmt"
	"go-tagger/db"
	"go-tagger/models"
	"go-tagger/services"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func validatePhotoFilename(oldName, newName string) error {
	if newName == "" || newName == "." || newName == ".." ||
		strings.TrimSpace(newName) != newName || strings.ContainsAny(newName, "/\\\x00") {
		return fmt.Errorf("enter a filename without path separators or leading/trailing spaces")
	}
	if !strings.EqualFold(filepath.Ext(oldName), filepath.Ext(newName)) {
		return fmt.Errorf("the file extension cannot be changed")
	}
	return nil
}

func HandleRenamePhoto(c *gin.Context) {
	var input struct {
		Filename string `json:"filename" binding:"required"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "filename is required"})
		return
	}

	tx := db.DB.Begin()
	if tx.Error != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not start filename update"})
		return
	}
	defer tx.Rollback()
	var photo models.Photo
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("file_hash = ?", c.Param("hash")).First(&photo).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Photo not found"})
		} else {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not load photo for renaming"})
		}
		return
	}
	oldName := filepath.Base(photo.FilePath)
	if err := validatePhotoFilename(oldName, input.Filename); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if oldName == input.Filename {
		c.JSON(http.StatusOK, gin.H{"file_path": services.ResolvePhotoPath(photo.FilePath)})
		return
	}

	oldPath := services.ResolvePhotoPath(photo.FilePath)
	info, err := os.Lstat(oldPath)
	if err != nil || !info.Mode().IsRegular() {
		c.JSON(http.StatusConflict, gin.H{"error": "Original file is unavailable or not a regular file"})
		return
	}
	newStoredPath := filepath.Join(filepath.Dir(photo.FilePath), input.Filename)
	newPath := services.ResolvePhotoPath(newStoredPath)
	if err := os.Link(oldPath, newPath); err != nil {
		if errors.Is(err, os.ErrExist) {
			c.JSON(http.StatusConflict, gin.H{"error": "A file with that name already exists"})
		} else {
			c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("Could not rename file: %v", err)})
		}
		return
	}
	if err := tx.Model(&photo).UpdateColumn("file_path", newStoredPath).Error; err != nil {
		if cleanupErr := os.Remove(newPath); cleanupErr != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("Database update failed; could not remove new link: %v", cleanupErr)})
			return
		}
		c.JSON(http.StatusConflict, gin.H{"error": "Could not update the filename in the database"})
		return
	}
	if err := os.Remove(oldPath); err != nil {
		if cleanupErr := os.Remove(newPath); cleanupErr != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("Could not remove original or clean up new link: %v", cleanupErr)})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("Could not remove original filename: %v", err)})
		return
	}
	if err := tx.Commit().Error; err != nil {
		if restoreErr := os.Link(newPath, oldPath); restoreErr != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("Database commit failed and original filename could not be restored; file remains at %s: %v", newPath, restoreErr)})
			return
		}
		if cleanupErr := os.Remove(newPath); cleanupErr != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("Database commit failed; original restored but new link could not be removed: %v", cleanupErr)})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Database commit failed; original filename restored"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"file_path": newPath})
}
