import { useState, useEffect } from "react";
import "./App.css";
import PdfPageOrganizerFinal from "./pdf";

const IconSun = ({ className = "w-3.5 h-3.5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
  </svg>
);

const IconMoon = ({ className = "w-3.5 h-3.5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />
  </svg>
);

const IconBrandMark = ({ className = "w-7 h-7" }) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    className={className}
    aria-hidden="true"
  >
    <rect width="32" height="32" rx="6" className="fill-zinc-900 dark:fill-zinc-100" />
    <path
      d="M9.5 7.5h8.75L22.5 11.75V24.5h-13V7.5Z"
      strokeWidth="1.75"
      strokeLinejoin="round"
      className="stroke-zinc-50 dark:stroke-zinc-900"
    />
    <path
      d="M18 7.5v4.5h4.5"
      strokeWidth="1.75"
      strokeLinejoin="round"
      className="stroke-zinc-50 dark:stroke-zinc-900"
    />
    <path
      d="M12.5 16.5h7M12.5 20h4.5"
      strokeWidth="1.75"
      strokeLinecap="round"
      className="stroke-blue-500 dark:stroke-blue-600"
    />
  </svg>
);

const CAPABILITIES = [
  {
    index: "01",
    title: "Merge & reorder",
    description:
      "Combine PDFs and images, reorder documents, or drag pages directly across files."
  },
  {
    index: "02",
    title: "Remove & split pages",
    description:
      "Exclude individual pages, duplicate or insert blanks, and target odd, even, or range selections."
  },
  {
    index: "03",
    title: "Preview & rotate",
    description:
      "Inspect pages at high resolution with keyboard shortcuts and rotate in 90-degree increments."
  },
  {
    index: "04",
    title: "Local processing",
    description:
      "Rendering and export run directly in browser memory with undo and redo support."
  }
];

function App() {
  const [hasFiles, setHasFiles] = useState(false);
  const [darkMode, setDarkMode] = useState(() => {
    if (typeof window === "undefined") return false;
    const saved = window.localStorage.getItem("pdfutil-theme");
    if (saved) return saved === "dark";
    return false;
  });

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
    window.localStorage.setItem("pdfutil-theme", darkMode ? "dark" : "light");
  }, [darkMode]);

  return (
    <div className="min-h-screen flex flex-col bg-zinc-50 dark:bg-[#0a0a0c] text-zinc-900 dark:text-zinc-100 transition-colors duration-150">
      {/* Top application bar */}
      <header className="sticky top-0 z-30 h-14 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114]">
        <div className="max-w-[92rem] h-full mx-auto px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <IconBrandMark className="w-7 h-7 shrink-0" />
            <div className="flex flex-col leading-none min-w-0">
              <span className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                PDF Studio
              </span>
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 whitespace-nowrap mt-0.5">
                by Webnex
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              title={darkMode ? "Switch to light theme" : "Switch to dark theme"}
              aria-label={darkMode ? "Switch to light theme" : "Switch to dark theme"}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-[#111114] active:scale-[0.98] cursor-pointer"
            >
              {darkMode ? (
                <>
                  <IconSun />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <IconMoon />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main workspace */}
      <main className="flex-1 max-w-[92rem] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col">
        {!hasFiles && (
          <div className="max-w-xl mb-6">
            <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-2">
              Webnex Document Tools
            </p>
            <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 leading-tight">
              PDF Studio
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1.5 leading-relaxed">
              Organize, reorder, rotate, delete, and merge PDFs and images directly in your browser.
              No account required and zero file uploads.
            </p>
          </div>
        )}

        <PdfPageOrganizerFinal onFileChange={setHasFiles} />

        {/* Capability index (shown cleanly when empty so editor stays focused) */}
        {!hasFiles && (
          <section
            aria-label="Capabilities"
            className="mt-10 border border-zinc-200 dark:border-zinc-800 rounded-lg bg-white dark:bg-[#111114] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200 dark:divide-zinc-800"
          >
            {CAPABILITIES.map((item) => (
              <div key={item.index} className="p-4 sm:p-5 flex flex-col gap-1.5">
                <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                  {item.index}
                </span>
                <h2 className="text-sm font-medium tracking-tight text-zinc-900 dark:text-zinc-100">
                  {item.title}
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  {item.description}
                </p>
              </div>
            ))}
          </section>
        )}
      </main>

      {/* Subtle footer */}
      <footer className="border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114]">
        <div className="max-w-[92rem] mx-auto px-4 sm:px-6 h-12 flex items-center justify-between gap-4 text-xs text-zinc-500 dark:text-zinc-400">
          <div className="flex items-center gap-1.5">
            <span className="font-medium text-zinc-700 dark:text-zinc-300">PDF Studio</span>
            <span>by Webnex</span>
          </div>
          <span className="hidden sm:inline text-zinc-400 dark:text-zinc-500">
            Client-side PDF processing
          </span>
        </div>
      </footer>
    </div>
  );
}

export default App;
