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

Video lengths are read from files in the background on startup and after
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
