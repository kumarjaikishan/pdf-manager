import { useState, useEffect } from 'react'
import './App.css'
import PdfPageOrganizerFinal from './pdf'

const IconSun = ({ className = "w-4 h-4" }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
);

const IconMoon = ({ className = "w-4 h-4" }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z" />
  </svg>
);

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
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 bg-mesh-pattern text-slate-900 dark:text-slate-100 transition-colors duration-300 pb-12">
      {/* Background glow ambient effects */}
      <div className="fixed top-0 left-1/4 w-96 h-96 bg-blue-400/10 dark:bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="fixed top-20 right-1/4 w-80 h-80 bg-purple-400/10 dark:bg-purple-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="relative max-w-[90rem] mx-auto px-4 sm:px-8 pt-6 sm:pt-8">
        <header className={hasFiles ? "mb-3" : "mb-6"}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 p-1 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-purple-600 flex items-center justify-center text-white shadow-md shadow-blue-500/20 font-bold text-lg">
                PDF
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight bg-gradient-to-r from-slate-900 via-blue-900 to-indigo-900 dark:from-white dark:via-slate-200 dark:to-indigo-200 bg-clip-text text-transparent">
                    PDF Studio
                  </h1>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                  by Jai Kishan
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 px-3 py-1.5 rounded-full shadow-xs">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                100% Client-side & Secure (Zero Uploads)
              </div>

              {/* Top Dark Mode Switch Button */}
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                title="Toggle light/dark theme"
                aria-label="Toggle light/dark theme"
                className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80 shadow-sm transition cursor-pointer"
              >
                {darkMode ? (
                  <>
                    <IconSun className="w-4 h-4 text-amber-400" />
                    <span>Light</span>
                  </>
                ) : (
                  <>
                    <IconMoon className="w-4 h-4 text-indigo-500" />
                    <span>Dark</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {!hasFiles && (
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 mt-3 max-w-2xl leading-relaxed">
              Reorder, delete, rotate, split, and merge pages across your PDF documents effortlessly inside your browser. Fast, private, and powerful.
            </p>
          )}
        </header>

        <PdfPageOrganizerFinal onFileChange={setHasFiles} />

        {/* SEO Features & Semantic Keywords Section */}
        <section className="mt-12 pt-8 border-t border-slate-200/80 dark:border-slate-800/80">
          <h2 className="text-lg font-bold text-slate-800 dark:text-slate-200 mb-4">
            Free Online PDF Utilities & Document Tools
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-white/70 dark:bg-slate-900/60 border border-slate-200/60 dark:border-slate-800/60">
              <h3 className="font-semibold text-sm text-slate-800 dark:text-slate-200 mb-1">🔗 Merge PDFs</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Combine multiple PDF files into one clean document seamlessly.</p>
            </div>
            <div className="p-4 rounded-xl bg-white/70 dark:bg-slate-900/60 border border-slate-200/60 dark:border-slate-800/60">
              <h3 className="font-semibold text-sm text-slate-800 dark:text-slate-200 mb-1">✂️ Delete & Split</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Remove unwanted pages or split files by range with bulk deletion tools.</p>
            </div>
            <div className="p-4 rounded-xl bg-white/70 dark:bg-slate-900/60 border border-slate-200/60 dark:border-slate-800/60">
              <h3 className="font-semibold text-sm text-slate-800 dark:text-slate-200 mb-1">🔄 Rotate & Reorder</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Drag and drop pages to rearrange order and adjust page orientation.</p>
            </div>
            <div className="p-4 rounded-xl bg-white/70 dark:bg-slate-900/60 border border-slate-200/60 dark:border-slate-800/60">
              <h3 className="font-semibold text-sm text-slate-800 dark:text-slate-200 mb-1">🔒 100% Private</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Processed completely client-side in your browser. Zero server uploads.</p>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}

export default App
