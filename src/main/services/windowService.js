








const { BrowserWindow } = require("electron");



const updateWindowTitle = (title) => {
  const windows = BrowserWindow.getAllWindows();
  windows.forEach((win) => {
    win.setTitle(title);
  });
};



module.exports = {
    updateWindowTitle,
}