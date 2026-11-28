const { contextBridge } = require("electron");

const config = require("./channels/config");
const project = require("./channels/project");
const projectMeta = require("./channels/projectMeta");
const themes = require("./channels/themes");
const state = require("./channels/state");
const entities = require("./channels/entities");
const relations = require("./channels/relations");
const types = require("./channels/types");
const documents = require("./channels/documents");
const files = require("./channels/files");
const tiles = require("./channels/tiles");
const windowChannel = require("./channels/window");
const exportChannel = require("./channels/export");
const moduleChannel = require("./channels/module");
const conversations = require("./channels/conversations");



contextBridge.exposeInMainWorld("api", {
    config, 
    project, 
    themes, 
    state,
    entities,
    relations,
    types,
    documents,
    files,
    projectMeta,
    tiles,
    window: windowChannel,
    export: exportChannel,
    module: moduleChannel,
    conversations,
});
