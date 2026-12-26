import { defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "lean-mech-watch",
		compatibilityDate: "2026-12-01",
		workersDev: false,
		previewUrls: false,
		domains: [
			"watch.specdriven.app",
		],
	},
});
