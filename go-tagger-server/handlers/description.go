package handlers

import (
	"errors"
	"go-tagger/db"
	"go-tagger/models"
	"go-tagger/services"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const maxDescriptionLength = 10000

func HandleUpdateDescription(c *gin.Context) {
	var input struct {
		Description string `json:"description"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid description."})
		return
	}
	description := strings.TrimSpace(input.Description)
	if len(description) > maxDescriptionLength {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Description is too long."})
		return
	}

	var photo models.Photo
	if err := db.DB.Where("file_hash = ?", c.Param("hash")).First(&photo).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Photo not found"})
		} else {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not load photo"})
		}
		return
	}
	if err := services.WriteDescription(photo.FilePath, description); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not write description to file: " + err.Error()})
		return
	}
	if err := db.DB.Model(&photo).UpdateColumn("description", description).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not save description"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"description": description})
}
