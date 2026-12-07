# NextGenTechnologist Portfolio

A quiet interface over living art. This is the portfolio of Jesse, a cybersecurity graduate (B.S., Southern New Hampshire University, 2026) looking for software, security, and full stack roles. It is built with **React 19, TypeScript, Tailwind CSS v4, WebGL2, and native browser APIs**, with no UI kit, game engine, or chart library.

## How this was built (AI disclosure)

I designed and directed this project, and the code was written with [Claude Code](https://claude.com/claude-code), an AI pair programmer. I want to be upfront about that.

My part was the product side and the review side. I chose what to build (the four backdrop scenes, the tools, the games), the look and voice, and every change along the way. I tested each change on the live deploy previews and sent back what was not right, for example the washer on the bolt sitting on the wrong side of the nut, a sprocket that snapped back at the end of its turn, and attack lines that escaped the firewall. Every change went through a pull request with automated tests and a production build before it was merged.

Because the code was AI written, it is commented heavily on purpose. Every file opens with a header explaining its job, and the tricky parts (the shaders, the game simulations, the math) explain how and why they work, so anyone reviewing the repo, me included, can follow it. Most functions also carry a short "Pseudocode:" block that walks through the logic step by step in plain language before the real code starts.

The page itself is almost empty: large type, hairlines, and space. All of the color and movement comes from a generative backdrop written in GLSL that reacts to your cursor. On top of it sit four working tools, four playable games, two live websites, and a real terminal.

## What is on it

### The backdrop (WebGL2 + GLSL)

Four switchable scenes, each a fragment shader written from scratch. Each scene brings its own palette, which re-tints the whole site.

| Scene | What it is |
| --- | --- |
| **Breach** | A 3D network laid out on a floor in perspective, gliding toward the camera. Every nine seconds an attack lands: a lock-on ring, a strike arcing out of the sky, a shockwave, red infection racing along the links, and a firewall curtain rising to contain it. Nodes brighten near your cursor, and clicking fires a probe. |
| **Glyph** | A spinning donut drawn in text characters with the classic `.,-~:;=!*#$@` ramp, in the spirit of Andy Sloane's donut.c. Each character cell raymarches the torus, and glyphs come from a 5×7 bitmap font packed into integers. |
| **Drivetrain** | An air-cooled 60° V-twin as a blueprint cutaway: finned barrels and heads, rocker covers, pushrod tubes, an air cleaner, exhaust headers into a muffler, and a sprocket driving a chain. Inside, pistons on I-beam rods share one crank pin, a counterweighted flywheel spins, valve springs squeeze as their rockers tip, and each power stroke sparks and flashes. Moving fast or scrolling revs it. |
| **Chrome** | A machined hex bolt, nut, and washer in polished chrome, with a thread runout and a chamfered tip. Sweeping your cursor across screws the nut along the thread, and a click spins it. The rim light slowly cycles through colors. |

### Tools (all client side, nothing leaves your browser)

| Tool | What it does |
| --- | --- |
| **Password Lab** | Entropy and crack time analysis, plus a generator using `crypto.getRandomValues` with unbiased rejection sampling. |
| **Crypto Kit** | SHA-1 to SHA-512 hashing via `SubtleCrypto`, and UTF-8 safe Base64, hex, binary, URL, and ROT13 codecs. |
| **Subnet Calculator** | Network, broadcast, host ranges, and a live binary view for any IPv4 CIDR block. O(1) bitwise math. |
| **Mission Board** | A Kanban board with native HTML5 Drag and Drop, keyboard fallbacks, and localStorage persistence. |

### Games (Canvas and DOM, no game libraries)

| Game | What it is |
| --- | --- |
| **Firewall Defender** | A network tower defense game. Place Firewalls, Scanners, Sandboxes, and Honeypots on a live network map, fire four abilities on cooldowns, and hold the core against worms, trojans, DDoS swarms, polymorphic malware, botnets, and a boss every fifth wave (Ransomware, Rootkit, Zero-day). Each threat comes with a one line field note on the real defense, and a Research Lab skill tree carries progress between runs. |
| **Signal Hunt** | A SOC analyst game. Logs stream past during a night shift in real formats (syslog, nginx, Windows Security events, Sysmon, Suricata), with eight attacks hidden inside, each stage tagged with its MITRE ATT&CK technique: SSH brute force, web exploits, phishing to ransomware, SQL injection, insider theft, account takeover, a worm, and a password spray. Flag the suspicious lines, search and pivot through the shift's history like a SIEM, then choose the response that fits (block the IP, isolate the host, disable the account, or reset the password). The wrong call costs points and gives the attacker time. A live dashboard shows a network map of the attacker's path, a threat gauge, an events graph, and mean time to contain. Fully keyboard playable. |
| **Byte Breaker** | A brick breaker with eight hand-built levels, explosive chain reactions, lasers, fireballs, and multi ball. |
| **Cipher Memory** | Match programming symbols across three tiers, with streaks, a limited peek power, and a mode where cards trade places. Fully keyboard accessible. |

### Live sites

Real websites I run on their own domains, shown as screenshot cards under Work.

| Site | What it is |
| --- | --- |
| **[NextGenTechnologist](https://nextgentechnologist.com)** | My blog and community helping people break into IT and cybersecurity, with a resource library, an animated network backdrop, and an admin login for publishing posts. |
| **[Sacred Stretch Yoga](https://sacredstretchyoga.com)** | A yoga site for my fiancé, with a drifting constellation backdrop and an admin login so new content goes up without code. |

### Interface details

- **One typeface family**: Geist and Geist Mono, set tight. Size does the shouting, not weight.
- **A clear zone**: the art steps back behind the hero copy, so the type stays crisp without an overlay.
- **Live telemetry**: the hero reads out pointer position and the real frame rate, written straight from the WebGL loop.

- **Liquid, magnetic buttons**: the hover color grows from the exact point your pointer enters, and the button leans toward the cursor.
- **Index rows** instead of cards: each project is one line that inverts on hover.
- **A cursor ring** that trails the mouse and grows over anything clickable.
- **A working terminal** with history, tab completion, and commands that drive the site (`help`, `play firewall`, `scene chrome`, `sudo hire-jesse`). It is a simulation that runs only in the visitor's browser: a fixed list of commands, no server, nothing executed. `sudo` is a joke.
- **A command palette** (`Ctrl + K` / `Cmd + K`) with fuzzy search.
- **A Netlify Forms** contact form with validation and a spam honeypot.
- **An easter egg**: try the Konami code (up, up, down, down, left, right, left, right, B, A).

## Engineering highlights

The decisions most worth reading the code for:

- **The art runs on the GPU.** Each scene is one fragment shader. Per frame, the CPU uploads eight uniforms and issues a single draw call, with zero allocations.
- **Adaptive resolution.** If frames run slow, the backdrop renders at a lower internal resolution to hold the frame rate, and every scene change starts back at full resolution. It stops entirely when the tab is hidden or a game window is open.
- **React renders state changes, not frames.** Game worlds, the cursor ring, button effects, and the scroll progress line all write straight to the DOM or to refs. A 60 fps simulation never triggers a re-render.
- **Big O awareness.** Byte Breaker's ball tests at most four grid cells instead of every brick. Entities are deleted with O(1) swap-remove. Lookups use Maps built once at load. See the full table in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- **One source of truth for color.** Scene palettes are CSS variables. Components, Tailwind utilities, and the shaders all read the same values, so a scene change is one attribute write.
- **Code splitting.** Every game and tool is loaded with `React.lazy`, becoming its own small chunk that only downloads when opened (and preloads on hover).
- **No state library needed.** A 20 line observable store plus `useSyncExternalStore` powers the scene, the window launcher, and the mute toggle.
- **Pure, tested logic.** Game rules, the terminal interpreter, subnet math, password analysis, encoders, and the fuzzy matcher are pure functions covered by Vitest.
- **Security minded.** Reviewed against the OWASP Top 10. See [SECURITY.md](SECURITY.md) for the full list of defenses and how to report an issue. Every tool runs client side.
- **Accessible.** Semantic HTML, native `<dialog>` focus trapping, a skip link, keyboard paths for everything, and full `prefers-reduced-motion` support (the backdrop holds a single still frame).

## Tech stack

React 19 · TypeScript (strict) · Vite · Tailwind CSS v4 · WebGL2 / GLSL · Vitest · GitHub Actions · Netlify

Browser APIs used: WebGL2, Canvas 2D, Typed Arrays, Web Audio, `<dialog>`, Drag and Drop, Web Crypto, IntersectionObserver, Clipboard, Fullscreen, Page Visibility, Pointer Events, localStorage, matchMedia.

## Getting started

```bash
npm install
```

```bash
npm run dev
```

Other scripts:

| Command | Purpose |
| --- | --- |
| `npm run build` | Type check and build for production into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Run the unit tests once |
| `npm run typecheck` | Run the TypeScript compiler |
| `npm run test:watch` | Rerun the tests every time a file is saved |

## Deploying to Netlify

1. Push this repo to GitHub.
2. In Netlify, choose **Add new site → Import an existing project** and pick this repo.
3. Netlify reads `netlify.toml` automatically (build command `npm run build`, publish directory `dist`).
4. After the first deploy, open **Forms** in the Netlify dashboard. The `contact` form is detected automatically, and you can turn on email notifications there.

## Make it yours

All personal content lives in one place, so you never have to dig through components:

- `src/data/profile.ts`: name, headline, bio, off-the-clock notes, and links (update these if your links change)
- `src/data/skills.ts`: skills, each with a one line note
- `src/data/timeline.ts`: the path shown in the About section
- `src/data/catalog.ts`: the tools and games listed in Work
- `src/index.css`: scene palettes (search for `data-scene`)
- `src/art/shaders.ts`: the scenes themselves

## Project structure

```
src/
├── art/           # Generative backdrop: GLSL shaders and the WebGL engine
├── apps/          # Tools (lazy loaded)
├── games/         # Games: pure rules modules, components, shared engine
├── components/    # Navbar, launcher, palette, buttons, cursor ring
├── sections/      # Page sections (Hero, Work, About, ...)
├── terminal/      # Pure command interpreter and terminal UI
├── hooks/         # Custom React hooks
├── lib/           # Pure logic and small stores: subnet, password, encoding, sound, scene
└── data/          # Content you edit to personalize the site
```

## Documentation

- [SECURITY.md](SECURITY.md): the threat model, every defense mapped to the OWASP Top 10, and how to report a vulnerability.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the code is organized, the state management approach, and a Big O cheat sheet for every hot path.
- Every source file starts with a `@file` header explaining its job, and exported functions carry JSDoc comments with complexity notes where it matters.
- Functions with real logic include a `Pseudocode:` block, and every test file opens with a note on what it covers and why. A good way to learn the codebase is to read those blocks first, then the code under them.
