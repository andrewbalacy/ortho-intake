export const MODE_KEY = "orthointake-mode";

// Runs before the first paint: the saved choice, else the system setting.
export const MODE_SCRIPT = `(function(){var m;try{m=localStorage.getItem("${MODE_KEY}")}catch(e){}if(m!=="light"&&m!=="dark")m=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";document.documentElement.dataset.mode=m})()`;
