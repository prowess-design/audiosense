# Audiosense landing page

A static one-page site: plain HTML, CSS and JavaScript modules, with no build step. It runs from any web server, including MAMP (`http://localhost/audiosense/` with MAMP on port 80, or `http://localhost:8888/audiosense/` on MAMP's default ports). Opening `index.html` straight from disk won't work, because ES modules need a server.

## Structure

```
index.html                 All content and markup
assets/css/styles.css      Design tokens, layout, responsive rules, reduced-motion mode
assets/js/main.js          Lenis, GSAP ScrollTrigger, motion switch, nav, form, ToF lab
assets/js/depth-scene.js   Three.js: hero photo -> depth point cloud (scroll-driven)
assets/js/glasses-scene.js Three.js: procedural frame with five sensor fields (How it works)
assets/js/cues.js          Example audio cues (Web Audio earcon + speech synthesis)
assets/img/                WebP + JPEG images, depth map, rendered fallback stills
assets/fonts/              Atkinson Hyperlegible Next + Mono (self-hosted)
assets/vendor/             GSAP 3.15, Lenis 1.3, Three.js r187 (self-hosted, no CDNs)
```

## Before going live

- **Form:** set `data-endpoint="https://..."` on `#join-form`. Without it the form runs in demo mode: it validates and shows the thank-you message, but sends nothing.
- **Placeholder links:** Accessibility statement, Privacy, Cookies, the privacy notice link and NL/DE use `data-soon` and show a "coming soon" message.
- **Images:** the source images came from the PDF and max out at 1407 px wide. Higher-resolution originals will look sharper on large screens.
- **Source PDF:** `Audiosense_Landing_Page.pdf` sits in the web root. Move it out before deploying if it shouldn't be public.

## Accessibility notes

- The type is Atkinson Hyperlegible, designed by the Braille Institute for low-vision readers.
- The "Reduce motion" switch in the header follows the OS setting by default and remembers the visitor's choice (localStorage, not a cookie). In reduced mode, Lenis, scroll animation and the 3D loops are off, and static renders are shown instead.
- Canvases are `aria-hidden`; every visual has a text equivalent in the page.
- An axe-core check (WCAG 2.2 AA + best practice) reported 0 violations at the time of writing.

## Regenerating the depth map

`assets/img/hero-depth.png` was made with Depth Anything V2 (small, ONNX) from the hero photo. If the hero photo changes, regenerate it from the new photo so the point cloud lines up.
