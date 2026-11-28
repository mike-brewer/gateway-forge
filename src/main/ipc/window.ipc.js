const { ipcMain, shell } = require("electron");
const { updateWindowTitle } = require("../services/windowService");

function registerWindowIPC() {
    ipcMain.handle("window:open-external", (_e, url) => {
        if (typeof url === "string" && url.startsWith("https://")) {
            shell.openExternal(url);
            return { ok: true };
        }
        return { ok: false, error: "Only https:// URLs are allowed" };
    });


    ipcMain.handle("window:update-title", (_e, title) => {
        if (typeof title === "string") {
            if (title) {
                title = title.length > 50 ? title.slice(0, 47) + "..." : title;
                updateWindowTitle(`Gateway Forge - ${title}`);
            } else {
                updateWindowTitle(`Gateway Forge`);
            };
        }
    });
}

module.exports = { registerWindowIPC };
