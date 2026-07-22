# Viewer Contract

The runtime applies user textures only to mesh node names that normalize exactly to `background` and `foreground`.

- Export one independent `background` mesh and one independent `foreground` mesh.
- Give both meshes `POSITION`, `NORMAL`, and `TEXCOORD_0`.
- Match printable outline, dimensions, UV direction, and UV coverage.
- Offset `foreground` only slightly along the printable surface normal.
- Orient the printable surface like `assets/models/iphone17promax-clean.glb`: default view opens on the printable back.

Material names and Chinese names such as `后图` are not texture targets. A valid GLB can still be incompatible with this viewer contract.
