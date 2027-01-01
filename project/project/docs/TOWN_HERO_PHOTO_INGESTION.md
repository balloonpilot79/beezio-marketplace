# Town hero photo intake (offline, review first)

The 312-town directory mirror does not include photography. An existing
approved merchant/town photo may still load from the public homepage-media
view; otherwise the town renderer uses a state-scoped packaged image or its
explicitly labeled Main Street illustration. Images are never borrowed from a
different town. Maintain a count of photo-covered published towns separately
from directory town coverage.

To add real, reusable town imagery without paid lookups or runtime requests:

1. Match a published town **and state** by its exact directory scope ID.
2. Confirm the photo depicts that town (official caption/source or reliable
   location evidence), and an explicit commercial-use-compatible license or
   owner permission. No hotlinking, stock photo represented as that town,
   generated location imagery, or scraping a source prohibiting copying.
3. For reusable Wikimedia Commons material, record exact file description
   URL, creator, modifications, license URL and accurate alt/caption with
   town and archival date when available. Use an existing approved image
   where possible; preserve any attribution requirements.
4. Resize offline to a WebP thumbnail at most 300,000 bytes, targeting
   1200px width and 150KB; do not distort. Store under
   `public/daytona-market/<town>-<state>-hero.webp`. Add its unique entry to
   `shared/townHeroPhotos.json`. Never reuse a hero for two towns.
5. Run `vitest run shared/townHeroPhotos.test.ts`, check that the exact
   scope is in the approved public directory generation, review the actual
   picture/source/credit and display at phone widths. A source/license
   validation test is mechanical, not proof of location or rights.
6. Stage together in a preview-reviewed release; no automatic origin pulls,
   publication, or assignment of imagery absent explicit verification. If
   evidence is missing, keep the labeled illustration, not a fabricated
   photo.

Existing checks validate file format, bounded bytes, unique path, required
metadata and allowed source/license families. Expansion to the 299 currently
uncovered mirrored town scopes requires genuine photo research and review,
not silently using the illustration as a real local photograph.
