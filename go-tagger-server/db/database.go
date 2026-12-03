package db

import (
	"fmt"
	"go-tagger/models"
	"log"
	"os"
	"time"

	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

var DB *gorm.DB

// maxConnectRetries and connectRetryDelay bound how long Init will wait for
// Postgres to come up (e.g. after a host reboot where Docker hasn't finished
// starting the DB container yet) before giving up. Without this, a slow or
// temporarily-down DB would otherwise crash the whole server in a tight
// systemd restart loop instead of just waiting.
const (
	maxConnectRetries = 60
	connectRetryDelay = 5 * time.Second
)

func Init() {
	// Connection string for the Docker PostgreSQL container
	dsn := fmt.Sprintf("host=%s user=%s password=%s dbname=%s port=%s sslmode=disable TimeZone=America/Denver",
		os.Getenv("DB_HOST"),
		os.Getenv("DB_USER"),
		os.Getenv("DB_PASSWORD"),
		os.Getenv("DB_NAME"),
		os.Getenv("DB_PORT"),
	)

	var err error
	for attempt := 1; attempt <= maxConnectRetries; attempt++ {
		DB, err = gorm.Open(postgres.Open(dsn), &gorm.Config{})
		if err == nil {
			break
		}
		log.Printf("Failed to connect to database (attempt %d/%d): %v", attempt, maxConnectRetries, err)
		if attempt < maxConnectRetries {
			time.Sleep(connectRetryDelay)
		}
	}
	if err != nil {
		log.Fatal("Giving up connecting to database after repeated retries:", err)
	}

	// Automatically migrate core models and join tables
	if err := DB.AutoMigrate(&models.Photo{}, &models.Tag{}, &models.Person{}); err != nil {
		log.Fatalf("Failed to migrate database schema: %v", err)
	}
	log.Println("Database connection successful and schema migrated.")
}
