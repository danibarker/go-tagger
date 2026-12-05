## Multiple galleries

The server starts without a loaded gallery. Select **New Gallery** and enter
absolute paths on the server for the photos and thumbnails, plus a gallery
name. The name is also the PostgreSQL database name. Select a gallery from the
list to load it; use **Unload Gallery** to return to the list and choose
another. Gallery selection is shared by all clients connected to the server.

To keep an existing index, create a gallery using the existing `DB_NAME`,
`PHOTO_ROOT`, and `THUMBNAIL_ROOT`. The existing database is reused and does not
need to be reindexed. New databases are created as needed using the configured
database user and password; that PostgreSQL user needs `CREATEDB` permission
for new databases and access to any existing databases. Start indexing manually
after loading a new, empty gallery.

The server's configured `DB_NAME` remains the catalog database: it stores the
list of galleries, while each gallery's index and metadata remain in its own
database. Keep that database and its backup even when using other galleries.
The photo directory must already exist; the thumbnail directory can be created
when needed. Paths are interpreted on the server, not in the browser. Galleries
with overlapping photo paths share the underlying files: deleting or changing a
file in one gallery also affects the others.

Unloading is unavailable while indexing, background metadata writes, or video
duration scanning are running. The selected gallery is not restored after a
server restart. The `index` command-line mode continues to use the environment
variables rather than the gallery selected in the app.

API clients must send the URL-encoded gallery name in the `X-Gallery-Name`
header for gallery-specific `/api` requests. Requests for a gallery that is no
longer active are rejected.

## Gallery context menu

Right-click a photo for selection, download, delete, undo, and in-place tagging
actions. Above and below follow the gallery's photo order and include the clicked
photo, for both selecting and unselecting. Save Selection stores one selection by photo ID; saving again replaces it,
and Restore Selection selects only saved photos still on the current page.
Tag Photo and Download Photo do not change the selection. Undo reverses selection,
trash, and tag/people updates made in the gallery during the current session.

The filename search accepts PostgreSQL regular expressions. Matching is
case-sensitive by default; prefix a pattern with `(?i)` for case-insensitive
matching. For example, `(?i)vacation.*\.jpg$` finds matching JPEG filenames.

### Sorting and filenames

The Sorting panel orders the whole filtered gallery before pagination. Add
criteria in priority order, change their directions individually, or clear them
all. Dimensions use pixel area; people and subject tags use their alphabetically
ordered names. Unavailable dates, dimensions, and video lengths sort last.
Date added is when the photo was added to the database; date taken comes from
the file's metadata.

Video lengths are read from files in the background when a gallery is loaded and after
indexing or uploads. The panel reports progress or errors and can retry a failed
scan. Image thumbnails show dimensions; video thumbnails show duration.
Use Edit filename in the photo details to rename the actual file in its current
folder. The extension cannot be changed and existing files are never overwritten.

## Usage

```bash
$ npm install # or pnpm install or yarn install
```

### Learn more on the [Solid Website](https://solidjs.com) and come chat with us on our [Discord](https://discord.com/invite/solidjs)

## Available Scripts

In the project directory, you can run:

### `npm run dev`

Runs the app in the development mode.<br>
Open [http://localhost:5173](http://localhost:5173) to view it in the browser.

### `npm run build`

Builds the app for production to the `dist` folder.<br>
It correctly bundles Solid in production mode and optimizes the build for the best performance.

The build is minified and the filenames include the hashes.<br>
Your app is ready to be deployed!

## Deployment

Learn more about deploying your application with the [documentations](https://vite.dev/guide/static-deploy.html)
