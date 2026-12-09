import { useEffect, useRef, useState, type CSSProperties } from "react"
import TimePicker from "../components/TimePicker"
import { AssetShareModal } from "../components/ShareCard"
import { cropImageSource, readFileAsDataUrl } from "../utils/imageCrop"

const A = "/assets"
const assets = {
  back: `${A}/04f96.svg`,
  status: `${A}/76cef.svg`,
  empty: `${A}/ad465.png`,
  wallTexture: `${A}/3b14d.png`,
  cardTexture: `${A}/a045a.png`,
  dateStamp: `${A}/2710f.png`,
  pinBase: `${A}/947d3.svg`,
  pinStem: `${A}/5f4f3.svg`,
  pinHead: `${A}/7d3d3.svg`,
  timeStickerPb: `${A}/da19f.svg`,
  timeSticker: `${A}/72baf.svg`,
  stickerLoopPb: `${A}/55687.svg`,
  stickerLoop: `${A}/9a934.svg`,
  laurels: `${A}/47d8f.png`,
  addMedal: `${A}/3ec46.svg`,
  medalAction: `${A}/c0464.svg`,
  flashOff: `${A}/24380.svg`,
  camera: `${A}/69737.svg`,
  gallery: `${A}/39edd.svg`,
  reset: `${A}/aa39f.svg`,
  uploadCamera: `${A}/e21f1.svg`,
  continueAdd: `${A}/bf357.svg`,
  shareAchievement: `${A}/85ee2.svg`,
  share: `${A}/d6eab.svg`,
}

type Screen = "wall" | "identify" | "sides" | "form" | "success" | "detail"
type Medal = {
  id: number
  name: string
  city: string
  date: string
  distance: string
  time: string
  pb: boolean
  front: string
  back: string
  bib?: string
  certificate?: string
  hasBothSides: boolean
  edgeColor: string
  edgeLight: string
  edgeDark: string
  artCrop?: "wide" | "square"
}

type RGB = [number, number, number]
type MedalPalette = {
  edgeColor: string
  edgeLight: string
  edgeDark: string
}

const defaultMedalPalette: MedalPalette = {
  edgeColor: "rgb(112, 108, 99)",
  edgeLight: "rgb(188, 184, 173)",
  edgeDark: "rgb(47, 45, 41)",
}

const EMPTY_MEDAL_FORM = {
  name: "",
  city: "",
  date: "",
  distance: "",
  time: "",
  pb: false,
  bib: "",
  certificate: "",
}

function readImage(file: File, done: (value: string) => void) {
  const reader = new FileReader()
  reader.onload = () => done(String(reader.result))
  reader.readAsDataURL(file)
}

function rgbString([red, green, blue]: RGB) {
  return `rgb(${Math.round(red)}, ${Math.round(green)}, ${Math.round(blue)})`
}

function mixColor(color: RGB, target: RGB, amount: number): RGB {
  return color.map(
    (channel, index) => channel + (target[index] - channel) * amount,
  ) as RGB
}

function extractMedalColor(source: string): Promise<RGB> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    if (!source.startsWith("data:")) image.crossOrigin = "anonymous"
    image.onload = () => {
      const canvas = document.createElement("canvas")
      canvas.width = 48
      canvas.height = 48
      const context = canvas.getContext("2d", { willReadFrequently: true })
      if (!context) {
        reject(new Error("Canvas is unavailable"))
        return
      }
      context.drawImage(image, 0, 0, 48, 48)
      const pixels = context.getImageData(0, 0, 48, 48).data
      let red = 0
      let green = 0
      let blue = 0
      let weightTotal = 0

      for (let y = 0; y < 48; y += 1) {
        for (let x = 0; x < 48; x += 1) {
          const dx = x - 23.5
          const dy = y - 23.5
          if (dx * dx + dy * dy > 22 * 22) continue
          const index = (y * 48 + x) * 4
          const alpha = pixels[index + 3] / 255
          const r = pixels[index]
          const g = pixels[index + 1]
          const b = pixels[index + 2]
          const luminance = r * 0.299 + g * 0.587 + b * 0.114
          if (alpha < 0.5 || luminance < 22 || luminance > 244) continue
          const saturation = Math.max(r, g, b) - Math.min(r, g, b)
          const weight = alpha * (1 + saturation / 180)
          red += r * weight
          green += g * weight
          blue += b * weight
          weightTotal += weight
        }
      }

      if (!weightTotal) {
        reject(new Error("No usable medal colors"))
        return
      }
      resolve([red / weightTotal, green / weightTotal, blue / weightTotal])
    }
    image.onerror = () => reject(new Error("Unable to read medal image"))
    image.src = source
  })
}

function getMedalArtCrop(source: string): Promise<Medal["artCrop"]> {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => {
      resolve(
        image.naturalWidth / image.naturalHeight >= 1.25 ? "wide" : undefined,
      )
    }
    image.onerror = () => resolve(undefined)
    image.src = source
  })
}

function createMedalPalette(colors: RGB[]): MedalPalette {
  const color = colors.reduce<RGB>(
    (total, current) => [
      total[0] + current[0] / colors.length,
      total[1] + current[1] / colors.length,
      total[2] + current[2] / colors.length,
    ],
    [0, 0, 0],
  )
  return {
    edgeColor: rgbString(mixColor(color, [128, 128, 128], 0.12)),
    edgeLight: rgbString(mixColor(color, [255, 255, 255], 0.48)),
    edgeDark: rgbString(mixColor(color, [0, 0, 0], 0.58)),
  }
}

function parseTime(value: string) {
  const parts = value.split(":").map((part) => Number(part.trim()) || 0)
  return (parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0)
}

function formatTime(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = Math.floor(totalSeconds % 60)
  return [hours, minutes, seconds]
    .map((part) => String(part).padStart(2, "0"))
    .join(":")
}

function RaceName({ name }: { name: string }) {
  const marathonMatch = name.match(/^(.*?)(\s+(?:HALF\s+)?MARATHON)$/i)
  if (!marathonMatch) return <span>{name}</span>

  return (
    <>
      <span>{marathonMatch[1]}</span>
      <small>{marathonMatch[2].trim()}</small>
    </>
  )
}

function StatusBar() {
  const [time, setTime] = useState(() => {
    const now = new Date()
    return `${now.getHours()}:${String(now.getMinutes()).padStart(2, "0")}`
  })

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = new Date()
      setTime(`${now.getHours()}:${String(now.getMinutes()).padStart(2, "0")}`)
    }, 10000)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <div className="honor-status-bar" aria-label="Device status">
      <div className="honor-status-side">
        <span>{time}</span>
      </div>
      <div className="honor-dynamic-island" />
      <div className="honor-status-side">
        <img src={assets.status} alt="" />
      </div>
    </div>
  )
}

function TopBar({
  title,
  onBack,
  action,
}: {
  title: string
  onBack: () => void
  action?: React.ReactNode
}) {
  return (
    <header className="honor-header">
      <div className="honor-title-row">
        <button
          className="honor-icon-button"
          onClick={onBack}
          aria-label="Back"
        >
          <img src={assets.back} alt="" />
        </button>
        <h1>{title}</h1>
      </div>
      {action}
    </header>
  )
}

function GradientButton({
  children,
  onClick,
  type = "button",
  disabled = false,
}: {
  children: React.ReactNode
  onClick?: () => void
  type?: "button" | "submit"
  disabled?: boolean
}) {
  return (
    <button
      className="honor-gradient-button"
      onClick={onClick}
      type={type}
      disabled={disabled}
    >
      {children}
    </button>
  )
}

export default function WallOfHonor({ onBack }: { onBack: () => void }) {
  const [screen, setScreen] = useState<Screen>("wall")
  const [medals, setMedals] = useState<Medal[]>([])
  const [selected, setSelected] = useState<Medal | null>(null)
  const [captureSide, setCaptureSide] = useState<"front" | "back">("front")
  const [front, setFront] = useState("")
  const [back, setBack] = useState("")
  const [cameraError, setCameraError] = useState("")
  const [timePickerOpen, setTimePickerOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [medalMenuOpen, setMedalMenuOpen] = useState(false)
  const [headerScrolled, setHeaderScrolled] = useState(false)
  const [medalPalette, setMedalPalette] =
    useState<MedalPalette>(defaultMedalPalette)
  const [form, setForm] = useState(EMPTY_MEDAL_FORM)
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const galleryRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (screen !== "identify") return
    let cancelled = false
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: "environment" }, audio: false })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        streamRef.current = stream
        if (videoRef.current) videoRef.current.srcObject = stream
      })
      .catch(() =>
        setCameraError("Camera unavailable. Choose a photo from your library."),
      )
    return () => {
      cancelled = true
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
  }, [screen])

  useEffect(() => {
    if (!timePickerOpen && !medalMenuOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [timePickerOpen, medalMenuOpen])

  useEffect(() => {
    const updateHeader = () => setHeaderScrolled(window.scrollY > 4)
    updateHeader()
    window.addEventListener("scroll", updateHeader, { passive: true })
    return () => window.removeEventListener("scroll", updateHeader)
  }, [])

  useEffect(() => {
    let cancelled = false
    const sources = [front, back].filter(Boolean)
    Promise.all(
      sources.map((source) => extractMedalColor(source).catch(() => null)),
    ).then((colors) => {
      const availableColors = colors.filter((color): color is RGB => !!color)
      if (!cancelled && availableColors.length) {
        setMedalPalette(createMedalPalette(availableColors))
      }
    })
    return () => {
      cancelled = true
    }
  }, [front, back])

  const beginIdentify = (side: "front" | "back" = "front") => {
    setCaptureSide(side)
    setCameraError("")
    setScreen("identify")
  }

  const startNewMedal = () => {
    setFront("")
    setBack("")
    setForm({ ...EMPTY_MEDAL_FORM })
    setMedalPalette(defaultMedalPalette)
    beginIdentify("front")
  }

  const acceptMedalImage = async (source: string) => {
    try {
      const cropped = await cropImageSource(source, 1, 1200)
      if (captureSide === "front") setFront(cropped)
      else setBack(cropped)
      setScreen("sides")
    } catch {
      setCameraError("Unable to crop this image. Please choose another photo.")
    }
  }

  const captureMedalPhoto = () => {
    const video = videoRef.current
    if (!video?.videoWidth || !video.videoHeight) {
      setCameraError("The camera is not ready yet. Please try again.")
      return
    }
    const canvas = document.createElement("canvas")
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    canvas.getContext("2d")?.drawImage(video, 0, 0)
    void acceptMedalImage(canvas.toDataURL("image/jpeg", 0.92))
  }

  const saveMedal = async () => {
    if (
      !front ||
      !form.name.trim() ||
      !form.city.trim() ||
      !form.date ||
      !(Number(form.distance) > 0) ||
      parseTime(form.time) <= 0
    ) {
      return
    }
    const [sampledColors, artCrop] = await Promise.all([
      Promise.all(
        [front, back]
          .filter(Boolean)
          .map((source) => extractMedalColor(source).catch(() => null)),
      ),
      getMedalArtCrop(front),
    ])
    const availableColors = sampledColors.filter(
      (color): color is RGB => !!color,
    )
    const resolvedPalette = availableColors.length
      ? createMedalPalette(availableColors)
      : medalPalette
    const medal: Medal = {
      id: Date.now(),
      name: form.name.trim(),
      city: form.city.trim(),
      date: form.date,
      distance: form.distance,
      time: form.time,
      pb: form.pb,
      front,
      back,
      bib: form.bib || undefined,
      certificate: form.certificate || undefined,
      hasBothSides: Boolean(front && back),
      artCrop,
      ...resolvedPalette,
    }
    setMedals((current) =>
      [...current, medal].sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
      ),
    )
    setSelected(medal)
    setScreen("success")
  }

  const returnFromHeader = () => {
    if (screen === "wall") onBack()
    else if (screen === "detail") setScreen("wall")
    else if (screen === "form") setScreen("sides")
    else if (screen === "sides") setScreen("wall")
    else setScreen("wall")
  }

  return (
    <main
      className={`honor-page honor-screen-${screen}${
        headerScrolled ? " is-scrolled" : ""
      }`}
    >
      <StatusBar />
      {screen === "wall" && (
        <>
          <TopBar
            title="Wall of Honor"
            onBack={onBack}
            action={
              <button
                className="honor-add-action"
                onClick={startNewMedal}
                aria-label="Add medal"
              >
                <img
                  className="honor-action-icon"
                  src={assets.medalAction}
                  alt=""
                />
              </button>
            }
          />
          <div className="honor-wall">
            {medals.length === 0 ? (
              <section className="honor-empty">
                <div className="honor-empty-art">
                  <div>
                    <img src={assets.empty} alt="" />
                  </div>
                </div>
                <div>
                  <h2>No Medal here</h2>
                  <p>No medals yet,</p>
                  <p>Add your first one!</p>
                </div>
                <GradientButton onClick={startNewMedal}>
                  <img
                    className="honor-button-icon"
                    src={assets.addMedal}
                    alt=""
                  />
                  ADD MEDAL
                </GradientButton>
              </section>
            ) : (
              <section className="honor-grid" aria-label="Medals">
                {medals.map((medal) => (
                  <button
                    className="honor-card"
                    key={medal.id}
                    onClick={() => {
                      setSelected(medal)
                      setScreen("detail")
                    }}
                  >
                    <span className="honor-pin" aria-hidden="true">
                      <img src={assets.pinBase} alt="" />
                      <img src={assets.pinStem} alt="" />
                      <img src={assets.pinHead} alt="" />
                    </span>
                    <span className="honor-card-meta">
                      <b>{medal.city}</b>
                      {Number(medal.distance) > 20 &&
                        Number(medal.distance) < 22 && <em>#Half</em>}
                    </span>
                    <strong>
                      <RaceName name={medal.name} />
                    </strong>
                    <span className="honor-date-stamp" aria-label={medal.date}>
                      <img src={assets.dateStamp} alt="" />
                      <i>{medal.date.slice(0, 7).replace("-", ".")}</i>
                    </span>
                    <span className="honor-card-image">
                      <img
                        className={`honor-medal-art${
                          medal.artCrop === "wide"
                            ? " is-wide-crop"
                            : medal.artCrop === "square"
                              ? " is-square-fill"
                              : ""
                        }${medal.id > 0 ? " is-custom" : ""}`}
                        src={medal.front}
                        alt={`${medal.name} medal`}
                      />
                      <img
                        className="honor-card-texture"
                        src={assets.cardTexture}
                        alt=""
                      />
                    </span>
                    <span
                      className={`honor-time-sticker${
                        medal.pb ? " is-pb" : ""
                      }`}
                    >
                      <img
                        src={
                          medal.pb ? assets.timeStickerPb : assets.timeSticker
                        }
                        alt=""
                      />
                      <b>
                        {medal.time} {medal.pb && "PB"}
                      </b>
                      <img
                        src={
                          medal.pb ? assets.stickerLoopPb : assets.stickerLoop
                        }
                        alt=""
                      />
                    </span>
                  </button>
                ))}
              </section>
            )}
          </div>
        </>
      )}

      {screen === "identify" && (
        <>
          <TopBar title="Add Medal Photo" onBack={() => setScreen("sides")} />
          <section className="honor-camera-screen">
            <div className="honor-camera-view">
              <video ref={videoRef} autoPlay muted playsInline />
              {cameraError && (
                <p className="honor-camera-error">{cameraError}</p>
              )}
              <span className="honor-corner top-left" />
              <span className="honor-corner top-right" />
              <span className="honor-corner bottom-left" />
              <span className="honor-corner bottom-right" />
              <div className="honor-guide-frame" />
            </div>
            <div className="honor-camera-actions">
              <button aria-label="Flash unavailable">
                <img src={assets.flashOff} alt="" />
              </button>
              <button
                className="capture"
                onClick={captureMedalPhoto}
                aria-label="Capture medal"
              >
                <img src={assets.camera} alt="" />
              </button>
              <button
                onClick={() => galleryRef.current?.click()}
                aria-label="Choose from library"
              >
                <img src={assets.gallery} alt="" />
              </button>
              <input
                ref={galleryRef}
                hidden
                type="file"
                accept="image/*"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) {
                    void readFileAsDataUrl(file)
                      .then(acceptMedalImage)
                      .catch(() =>
                        setCameraError(
                          "Unable to read this image. Choose another photo.",
                        ),
                      )
                  }
                }}
              />
            </div>
            <p className="honor-camera-tip">
              <span>Tip:</span> Please fit one medal inside the frame, keep it
              flat, bright and hands-free.
            </p>
          </section>
        </>
      )}

      {screen === "sides" && (
        <>
          <TopBar title="Add Medal" onBack={() => setScreen("wall")} />
          <section className="honor-sides">
            <MedalSide
              image={front}
              label="Front"
              onClick={() => beginIdentify("front")}
            />
            <MedalSide
              image={back}
              label="The Other Side"
              onClick={() => beginIdentify("back")}
            />
            <GradientButton
              onClick={() => {
                if (front) setScreen("form")
              }}
              disabled={!front}
            >
              <img
                className="honor-button-icon"
                src={assets.continueAdd}
                alt=""
              />
              CONTINUE ADD MATCH INFO
            </GradientButton>
          </section>
        </>
      )}

      {screen === "form" && (
        <>
          <TopBar title="Medal Details" onBack={() => setScreen("sides")} />
          <form
            className="honor-form"
            onSubmit={(event) => {
              event.preventDefault()
              void saveMedal()
            }}
          >
            <div className="honor-medal-pair">
              <img src={front} alt="Medal front" />
              {back && <img src={back} alt="Medal back" />}
            </div>
            <SectionTitle>Race</SectionTitle>
            <Field
              required
              label="Race Name"
              value={form.name}
              onChange={(value) => setForm({ ...form, name: value })}
            />
            <DateField
              required
              label="Race Date"
              value={form.date}
              onChange={(value) => setForm({ ...form, date: value })}
            />
            <Field
              required
              label="Race City"
              value={form.city}
              onChange={(value) => setForm({ ...form, city: value })}
            />
            <SectionTitle>Performance</SectionTitle>
            <Field
              required
              label="Distance (KM)"
              inputMode="decimal"
              value={form.distance}
              onChange={(value) => setForm({ ...form, distance: value })}
            />
            <div className="honor-distance-chips">
              {[
                ["FULL", "42.195"],
                ["HALF", "21.0975"],
                ["10K", "10"],
              ].map(([label, value]) => (
                <button
                  type="button"
                  key={label}
                  onClick={() => setForm({ ...form, distance: value })}
                >
                  {label}
                </button>
              ))}
            </div>
            <PickerField
              required
              label="Time (HH:MM:SS)"
              value={form.time}
              placeholder="00 : 00 : 00"
              onClick={() => setTimePickerOpen(true)}
            />
            <label className="honor-toggle-row">
              <span>Personal best</span>
              <input
                type="checkbox"
                checked={form.pb}
                onChange={(event) =>
                  setForm({ ...form, pb: event.target.checked })
                }
              />
              <i />
            </label>
            <ImageUpload
              label="Race Bib"
              image={form.bib}
              onImage={(bib) => setForm({ ...form, bib })}
            />
            <ImageUpload
              label="Certificate"
              image={form.certificate}
              onImage={(certificate) => setForm({ ...form, certificate })}
            />
            <GradientButton
              type="submit"
              disabled={
                !front ||
                !form.name.trim() ||
                !form.city.trim() ||
                !form.date ||
                !(Number(form.distance) > 0) ||
                parseTime(form.time) <= 0
              }
            >
              SAVE MEDAL
            </GradientButton>
          </form>
        </>
      )}

      {screen === "success" && selected && (
        <>
          <div className="honor-success-backdrop" />
          <section className="honor-success-sheet">
            <span className="honor-sheet-handle" />
            <div className="honor-success-copy">
              <h2>Congratulations!</h2>
              <p>You have won a new medal.</p>
            </div>
            <div className="honor-celebration">
              {selected.hasBothSides ? (
                <div
                  className="honor-medal-3d-scene"
                  aria-label={`${selected.name} medal, front and back`}
                  style={
                    {
                      "--medal-edge": selected.edgeColor,
                      "--medal-edge-light": selected.edgeLight,
                      "--medal-edge-dark": selected.edgeDark,
                    } as CSSProperties
                  }
                >
                  <div className="honor-medal-3d">
                    {Array.from({ length: 9 }, (_, index) => (
                      <span
                        key={index}
                        className="honor-medal-depth"
                        style={{
                          transform: `translateZ(${index - 4}px)`,
                        }}
                      />
                    ))}
                    <div className="honor-medal-face front">
                      <img
                        src={selected.front}
                        alt={`${selected.name} medal front`}
                      />
                    </div>
                    <div className="honor-medal-face back">
                      <img
                        src={selected.back}
                        alt={`${selected.name} medal back`}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <img
                  className="medal"
                  src={selected.front}
                  alt={`${selected.name} medal`}
                />
              )}
            </div>
            <div className="honor-achievement-row">
              <img className="honor-laurel left" src={assets.laurels} alt="" />
              <div className="honor-success-result">
                {selected.pb && <b>PB</b>}
                <strong>{selected.time}</strong>
                <em>{selected.name}</em>
              </div>
              <img className="honor-laurel right" src={assets.laurels} alt="" />
            </div>
            <GradientButton onClick={() => setShareOpen(true)}>
              <img
                className="honor-button-icon"
                src={assets.shareAchievement}
                alt=""
              />
              SHARE ACHIEVEMENT
            </GradientButton>
            <button
              className="honor-view-wall"
              onClick={() => setScreen("wall")}
            >
              VIEW WALL OF HONOR
            </button>
          </section>
        </>
      )}

      {screen === "detail" && selected && (
        <>
          <TopBar
            title={selected.name}
            onBack={() => {
              setMedalMenuOpen(false)
              setScreen("wall")
            }}
            action={
              <button
                className="honor-add-action"
                aria-label="Medal actions"
                onClick={() => setMedalMenuOpen(true)}
              >
                <img className="honor-action-icon" src={assets.share} alt="" />
              </button>
            }
          />
          <article className="honor-detail">
            <img
              className={`honor-detail-medal${
                selected.artCrop === "square" ? " is-square-fill" : ""
              }`}
              src={selected.front}
              alt={`${selected.name} medal`}
            />
            <div className="honor-detail-result">
              {selected.pb && <b>PB</b>}
              <strong>{selected.time}</strong>
              <em>{selected.city}, China</em>
              <small>
                Race Date.{" "}
                {new Date(`${selected.date}T00:00`).toLocaleDateString("en", {
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })}
              </small>
            </div>
            {selected.bib && (
              <>
                <SectionTitle>Race Bib</SectionTitle>
                <img
                  className="honor-document bib"
                  src={selected.bib}
                  alt="Race bib"
                />
              </>
            )}
            {selected.certificate && (
              <>
                <SectionTitle>Certificate</SectionTitle>
                <img
                  className="honor-document"
                  src={selected.certificate}
                  alt="Race certificate"
                />
              </>
            )}
          </article>
          {medalMenuOpen && (
            <div
              className="shoe-overlay"
              role="presentation"
              onClick={() => setMedalMenuOpen(false)}
            >
              <div
                className="shoe-action-sheet"
                role="dialog"
                aria-label="Medal actions"
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  onClick={() => {
                    setMedalMenuOpen(false)
                    setShareOpen(true)
                  }}
                >
                  Share
                </button>
                <button
                  className="danger"
                  onClick={() => {
                    setMedals((current) =>
                      current.filter((medal) => medal.id !== selected.id),
                    )
                    setMedalMenuOpen(false)
                    setShareOpen(false)
                    setSelected(null)
                    setScreen("wall")
                  }}
                >
                  Delete
                </button>
                <button
                  className="cancel"
                  onClick={() => setMedalMenuOpen(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {shareOpen && selected && (
        <AssetShareModal
          data={{
            kind: "medal",
            name: selected.name,
            image: selected.front,
            time: selected.time,
            city: selected.city,
            pb: selected.pb,
            imageFit:
              selected.artCrop === "wide"
                ? "cover"
                : selected.artCrop === "square"
                  ? "fill"
                  : "contain",
          }}
          onClose={() => setShareOpen(false)}
        />
      )}

      {screen !== "wall" && screen !== "success" && (
        <button className="sr-only" onClick={returnFromHeader}>
          Back
        </button>
      )}
      {timePickerOpen && (
        <TimePicker
          field="time"
          initialSeconds={parseTime(form.time)}
          title="FINISH TIME"
          subtitle="HH : MM : SS"
          onSave={(seconds) => {
            setForm((current) => ({
              ...current,
              time: formatTime(seconds),
            }))
            setTimePickerOpen(false)
          }}
          onCancel={() => setTimePickerOpen(false)}
        />
      )}
    </main>
  )
}

function MedalSide({
  image,
  label,
  onClick,
}: {
  image: string
  label: string
  onClick: () => void
}) {
  return (
    <button className="honor-side-card" type="button" onClick={onClick}>
      {image ? (
        <>
          <span className="honor-reset">
            <img src={assets.reset} alt="" />
            RESET
          </span>
          <img src={image} alt={label} />
        </>
      ) : (
        <span className="honor-add-side">
          <img src={assets.uploadCamera} alt="" />
          {label}
        </span>
      )}
    </button>
  )
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="honor-section-title">
      <span>{children}</span>
      <i />
    </h2>
  )
}

function Field({
  label,
  value,
  onChange,
  required,
  type = "text",
  placeholder,
  inputMode,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  required?: boolean
  type?: string
  placeholder?: string
  inputMode?: "decimal"
}) {
  return (
    <label className="honor-field">
      <span>
        {required && <b>*</b>}
        {label}
      </span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        type={type}
        placeholder={placeholder}
        inputMode={inputMode}
        required={required}
      />
    </label>
  )
}

function DateField({
  label,
  value,
  onChange,
  required,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  required?: boolean
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const openPicker = () => {
    const input = inputRef.current
    if (!input) return
    if (typeof input.showPicker === "function") input.showPicker()
    else input.click()
  }

  return (
    <label className="honor-field honor-picker-field">
      <span>
        {required && <b>*</b>}
        {label}
      </span>
      <button type="button" onClick={openPicker} aria-label="Choose race date">
        {value ? value.split("-").join(" / ") : ""}
      </button>
      <input
        ref={inputRef}
        className="honor-native-date"
        type="date"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        tabIndex={-1}
        required={required}
      />
    </label>
  )
}

function PickerField({
  label,
  value,
  placeholder,
  required,
  onClick,
}: {
  label: string
  value: string
  placeholder: string
  required?: boolean
  onClick: () => void
}) {
  return (
    <label className="honor-field honor-picker-field">
      <span>
        {required && <b>*</b>}
        {label}
      </span>
      <button type="button" onClick={onClick}>
        <span className={value ? "" : "placeholder"}>
          {value || placeholder}
        </span>
      </button>
    </label>
  )
}

function ImageUpload({
  label,
  image,
  onImage,
}: {
  label: string
  image: string
  onImage: (value: string) => void
}) {
  return (
    <label className="honor-image-upload">
      <span>{label}</span>
      <div>
        {image ? (
          <img src={image} alt={label} />
        ) : (
          <>
            <img
              className="honor-upload-icon"
              src={assets.uploadCamera}
              alt=""
            />
            <b>{label}</b>
          </>
        )}
      </div>
      <input
        hidden
        type="file"
        accept="image/*"
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) readImage(file, onImage)
        }}
      />
    </label>
  )
}
