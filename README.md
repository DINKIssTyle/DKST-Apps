## DKST XP Terrain Editor

<div align="center">
  <img src="Apps/DKST-XP-Terrain-Editor/appicon.png" width="128">
</div>
<div align="center">
  <img src="Apps/Platform/windows.png" width="24">
  <img src="Apps/Platform/apple.png" width="24">
  <img src="Apps/Platform/linux.png" width="24">
<br><br></div>

**English** · [한국어](Apps/DKST-XP-Terrain-Editor/README.ko.md) · [한국어 사용자 매뉴얼](Apps/DKST-XP-Terrain-Editor/user-guide.ko.md)

DKST XP Terrain Editor is a desktop application for browsing X-Plane Ortho scenery and default base terrain and editing terrain elevations and mesh topology. You can save an edited tile as a full Ortho4XP `.mesh` or apply the edits to an existing scenery DSF. This documentation covers version 0.17.0.

Original `.mesh` and `.cfg` files are optional for an existing Ortho scenery tile: the app can prepare editable terrain from its DSF. Existing `terrain` and `textures` are reused; without CFG, geometry-derived normals use standard strength 1.

The application is now branded **DKST XP Terrain Editor**. Its existing application identifier, settings/cache locations and tile-local `dkst` project files remain compatible.

**[User guide](Apps/DKST-XP-Terrain-Editor/user-guide.en.md)**

## Features

| Feature | What you can do |
| --- | --- |
| Scenery browser | Find Ortho tiles in the X-Plane library or open a work folder directly. Inspect the work area or the whole tile in 2D and 3D. |
| X-Plane base terrain editing | Choose **Library → X-Plane Base DSF**, preview a stock tile, and use **Clone for editing** to create a Custom Scenery pack. Edit, save and build the copy while retaining the installed Global Scenery source. No original `.mesh` or `.cfg` is required; the current viewport displays base terrain geometry only. |
| 3D viewport | Toggle mesh, imagery, wireframe, and water. Use top, orthographic, or perspective views and exaggerate the displayed elevation with Y-axis Scale. |
| Toolbar and input | Choose icon/text display modes from a toolbar context menu and read functional tooltips. Adjust numeric fields by horizontal dragging or scrolling; switch between Metric and US units. |
| Lighting and upper-scenery preview | Preview time-dependent sunlight, shadows, and supported building LM night textures. Display OBJ/FAC buildings as references with distance and LOD controls, without affecting terrain edits or output. |
| Vertex and face editing | Select vertices, edges, or faces with Brush, Rectangle, Polygon, or Click; switch modes with Z/X/C. Enter elevations, flatten a selection, or drag the Y-axis handle with Soft Selection. Store named selections in the project. |
| Mesh topology | Cut faces, subdivide selected faces, or merge faces into an N-gon. Selected-face subdivision improves coplanar triangulation by default. |
| Normal selection and Bevel | Select connected faces by geometric normal angle and round selected face outlines or individual edges, including concave wall-to-ground corners. Vertex Bevel also rounds pointed peaks and depressions. Supports 100% inward bevels and locally reduced contacts in narrow regions. |
| Selection-sized defaults | Suggest subdivision spacing and bevel width from one tenth of the shorter horizontal selection span. Manual values stay unchanged for the same selection, with Metric/US display. |
| Terrain brushes | Raise or lower terrain, smooth slopes, or paint a mask and apply elevation changes to it. |
| Runway Slope | Edit an actual terrain cross-section along a drawn direction in the selected m/ft units. Use reference images, a soft brush, point alignment, and a knife to refine the profile. |
| External editing | Export OBJ, MTL, and textures. Inspect the edited OBJ and merge it back into the tile, with a repair-copy workflow for supported defects. |
| DSF output and backups | Reuse existing scenery assets, validate the generated DSF, and back up the current file before replacement. |
| Tile projects | Keep edits, recovery data, exports, and build results inside the tile pack's `dkst` folder. Reopen the tile folder to resume work. |

## Workspaces

- **Explore** to inspect scenery and define a work area.
- **In-app editing** to edit terrain directly.
- **External editing** to round-trip a mesh through Blender or another 3D editor.


## Download
[XP Terrain Editor Download](https://github.com/DINKIssTyle/DKST-Apps/releases/tag/XPTerrainEditor)

<div><br><br><br></div>


## DKST GIF Converter

<div align="center">
  <img src="Apps/DKST-GIF-Converter/Appicon.png" width="128">
</div>
<div align="center">
  <img src="Apps/Platform/windows.png" width="24">
  <img src="Apps/Platform/apple.png" width="24">
  <img src="Apps/Platform/linux.png" width="24">
<br></div>

### This is a multi-functional tool that can convert video clips to GIF, WebP, and WebM. It offers features such as cropping, resizing, trimming, background transparency, along with simple sticker and text overlay options.

#### Key Features
- Single segment In/Out editing, automatic FPS/speed calculation, manual frame count/delay
- Auto-zoom selected segment, precise trim by holding handles, vertical playback line navigation on track
- Handle drag crop, aspect ratio lock/independent height/scale resize
- Korean multi-line captions with emojis, font/color/background/shadow styles, time display and drag position editing
- Move/scale/rotate with text/sticker selection handles. Shift for horizontal move, aspect ratio scale, 5-degree rotation
- 157 stickers across 6 categories, import transparent images (PNG/JPEG/WebP/GIF/BMP)
- Frame-by-frame movement, J/K/L navigation and playback looping
- Switch between Settings / Overlays in the right sidebar
- Forward/Reverse/ping-pong, GIF loop count and last frame wait
- 2-256 color settings for Ordered/Error Diffusion, gifski high-quality auto coloring
- Default enabled GIF playback compatibility mode: resamples short frames while maintaining one cycle length
- Output to GIF/MP4/WebP/WebM and switch format-specific Settings, maintaining common and format-specific values
- WebP lossy/lossless · quality · compression effort · repeat settings, MP4 (H.264)/WebM (VP9) quality · encoding speed
- GIF/WebP transparent background: retain original alpha or remove specified color, set color/HEX · frame dropper · tolerance range, select opaque background color
- Preview image/video before saving, check actual size/resolution, explicit Save, Undo
- Confirm cycle time · frame count · loop count recorded in the final GIF



### Download
[GIF Converter Download](https://github.com/DINKIssTyle/DKST-Apps/releases#release-GIFConverter)



<div><br><br><br></div>

## DKST Wikiviewer

<div align="center">
  <img src="Apps/DKST-Wikiviewer/appicon.png" width="128">
</div>
<div align="center">
  <img src="Apps/Platform/windows.png" width="24">
  <img src="Apps/Platform/apple.png" width="24">
  <img src="Apps/Platform/linux.png" width="24">
  <img src="Apps/Platform/android.png" width="24">
<br></div>

### Enjoy offline Wikipedia and ZIM archives anytime, anywhere. Save once, access forever—no internet required. Knowledge at your fingertips, made easier than ever.

#### Overview
Explore Knowledge Offline, Your Way.
DKST Wikiviewer is a powerful and lightweight ZIM file viewer designed to open offline Wikipedia and ZIM archives anytime, anywhere. Experience seamless offline reading with fast search, custom bookmarks, random page discovery, and a continuous Text-to-Speech (TTS) engine that turns any article into an audio experience.

#### Key Features
- Complete ZIM Archive Viewer
- Seamlessly open and browse Wikipedia, Wiktionary, TED talks, and other ZIM archives completely offline without relying on an internet connection.
- Lightning-Fast Search
- Instantly query massive offline databases. Find articles, terms, and topics in seconds.
- Continuous Text-to-Speech (TTS) Player
- Turn articles into audiobooks. Listen to continuous TTS playback across pages—perfect for commuting, working out, or multitasking while learning on the go.
- Smart Bookmarks & History
- Save essential articles for instant access later and easily track your reading history to pick up right where you left off.
- Random Page Discovery
- Spark your curiosity with a single tap. Explore new and unexpected topics randomly selected from your loaded ZIM archives.
Why You'll Love DKST Wikiviewer
- 100% Offline Independence: Save your bandwidth and access the sum of human knowledge even in remote areas, during flights, or under low-connectivity conditions.
- Distraction-Free Reading: Enjoy a clean, optimized reader view focused entirely on your reading and listening experience.
- Hands-Free Learning: Continuous TTS playback allows you to effortlessly consume knowledge without having to stare at the screen.




### Download
[Wikiviewer Download](https://github.com/DINKIssTyle/DKST-Apps/releases/tag/Wikiviewer)







<div><br><br><br></div>

> This is a collection of DKST series apps without separate public repositories.

