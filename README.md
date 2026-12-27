# rs_visuals photo gallery
1. Create a free Cloudinary account.
2. Settings > Upload: add an upload preset with signing mode "Unsigned".
3. Settings > Security: under "Restricted media types", untick "Resource list".
4. Put your cloud name and preset name in js/config.js.
5. Deploy this folder as a Git-connected Netlify site so Netlify builds the Edge Function in `netlify/edge-functions`.

## Single-account sign-in

There is no public sign-up. In Netlify, add these environment variables with the **Functions** scope, then trigger a new deploy:

- `GALLERY_USERNAME`: the one allowed username (for example, `Murali`)
- `GALLERY_PASSWORD`: a unique password of at least 12 characters
- `SESSION_SECRET`: a random secret of at least 32 characters

Do not put these values in the source files or `netlify.toml`. Change any password that has been shared in chat. The login gate protects the gallery site routes; Cloudinary assets may still be publicly accessible by direct URL. For private photos, Cloudinary delivery and listing must also be changed to authenticated/signed access.

After sign-in, the app opens the locally saved album named `Rs` when available; otherwise it shows the album list. QR links continue to open their requested album.

Newly uploaded photos can be deleted from the current page while Cloudinary's temporary delete token is valid (about 10 minutes). Older photos need to be deleted through Cloudinary.

The gallery's **Save photo** button places the circular logo above the phone number, without a rectangular background, at the bottom-right of the downloaded image. Direct Cloudinary image URLs may still provide the original without this watermark.
