package db

import (
	"fmt"
	"go-tagger/models"
	"log"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/stdlib"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

var DB *gorm.DB
var Catalog *gorm.DB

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
	Catalog = DB
}

// OpenGallery connects to an existing database, creating it only when requested.
func OpenGallery(name string, create bool) (*gorm.DB, error) {
	var exists bool
	if err := Catalog.Raw("SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = ?)", name).Scan(&exists).Error; err != nil {
		return nil, err
	}
	if !exists {
		if !create {
			return nil, fmt.Errorf("gallery database %q does not exist", name)
		}
		// PostgreSQL identifiers cannot be supplied as query parameters.
		quoted := `"` + strings.ReplaceAll(name, `"`, `""`) + `"`
		if err := Catalog.Exec("CREATE DATABASE " + quoted).Error; err != nil {
			return nil, fmt.Errorf("create database: %w", err)
		}
	}
	config, err := pgx.ParseConfig("sslmode=disable")
	if err != nil {
		return nil, err
	}
	config.Host = os.Getenv("DB_HOST")
	config.User = os.Getenv("DB_USER")
	config.Password = os.Getenv("DB_PASSWORD")
	config.Database = name
	if value := os.Getenv("DB_PORT"); value != "" {
		port, err := strconv.ParseUint(value, 10, 16)
		if err != nil {
			return nil, fmt.Errorf("invalid DB_PORT: %w", err)
		}
		config.Port = uint16(port)
	}
	config.RuntimeParams["timezone"] = "America/Denver"
	conn := stdlib.OpenDB(*config)
	database, err := gorm.Open(postgres.New(postgres.Config{Conn: conn}), &gorm.Config{})
	if err != nil {
		conn.Close()
		return nil, err
	}
	if err := database.AutoMigrate(&models.Photo{}, &models.Tag{}, &models.Person{}); err != nil {
		conn.Close()
		return nil, fmt.Errorf("migrate gallery database: %w", err)
	}
	return database, nil
}
