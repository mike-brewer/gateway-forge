
const { GWF_DARK, GWF_LIGHT } = require('./themes');


function ID(pattern=[6,2,8,4,4]) {
    // pattern will be a comma sperarated list of values
    // we will return a random set of upper/lower letters and numbers for each segment
    // and join them with dashes
    const segments = pattern?.map((len) => {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        let segment = '';
        for (let i = 0; i < len; i++) {
            segment += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        return segment;
    });
    return segments.join('-');
};





function generateDefaultProjectState () {
    return { 
        version: 1,
        lastOpened: Date.now(),
        sidebar: "settings",
        openedId: null,

        ui: {
            fontFamily: "Rajdhani",
        },

        layouts: [
            { active: true,  workspace: "editor", recentlyOpened: [], openedId: null },
            { active: false, workspace: "editor", recentlyOpened: [], openedId: null },
            { active: false, workspace: "editor", recentlyOpened: [], openedId: null },
            { active: false, workspace: "editor", recentlyOpened: [], openedId: null },
        ],
        activeLayouts: [0],
    };

}





function generateDefaultTypesObject () {
    return {
        entity: {},
        relation: {},
    };
}

function generateDefaultTypesObject_LEGACY () {
    return {
        entity: {
            entity: {
                color: "",
                subtypes: {}
            },
            folder: {
                color: "",
                subtypes: {}
            },
            character: {
                color: "",
                subtypes: {
                    protagonist: { color: ""  },
                    antagonist: { color: "" },
                    deuteragonist: { color: "" },
                    support: { color: "" },
                    minor: { color: "" },
                    npc: { color: "" },
                    player: { color: "" },
                    companion: { color: "" },
                    mentor: { color: "" },
                    rival: { color: "" },
                    villain: { color: "" },
                    deity: { color: "" },
                }
            },
            location: {
                color: "",
                subtypes: {
                    city: { color: ""  },
                    town: { color: "" },
                    village: { color: "" },
                    capital: { color: "" },
                    district: { color: "" },
                    building: { color: "" },
                    landmark: { color: "" },
                    dungeon: { color: "" },
                    ruin: { color: "" },
                    fortress: { color: "" },
                    temple: { color: "" },
                    planet: { color: "" },
                    moon: { color: "" },
                    star_system: { color: "" },
                    continent: { color: "" },
                    country: { color: "" },
                    realm: { color: "" },
                    dimension: { color: "" },
                }
            },
            organization: {
                color: "",
                subtypes: {
                    empire: { color: ""  },
                    kingdom: { color: "" },
                    nation_state: { color: "" },
                    guild: { color: "" },
                    corporation: { color: "" },
                    faction: { color: "" },
                    cult: { color: ""  },
                    team: { color: "" },
                    alliance: { color: "" },
                    clan: { color: "" },
                    religion: { color: "" },
                    dynasty: { color: "" },
                    house: { color: "" },
                    syndicate: { color: "" },
                    rebellion: { color: "" }
                }
            },
            event: {
                color: "",
                subtypes: {
                    historical: { color: ""  },
                    battle: { color: "" },
                    war: { color: "" },
                    cataclysm: { color: "" },
                    coronation: { color: "" },
                    assassination: { color: "" },
                    discovery: { color: "" },
                    migration: { color: "" },
                    revolution: { color: "" },
                    festival: { color: "" },
                    ritual: { color: "" },
                    treaty: { color: "" },
                    disaster: { color: "" },
                    incident: { color: "" },
                    birth: { color: "" },
                    death: { color: "" },
                    celebration: { color: "" },
                }
            },
            concept: {
                color: "",
                subtypes: {
                    system: { color: ""  },
                    magic: { color: "" },
                    technology: { color: ""  },
                    ideology: { color: ""  },
                    philosophy: { color: ""  },
                    religion: { color: ""  },
                    law: { color: ""  },
                    curse: { color: ""  },
                    prophecy: { color: ""  },
                    language: { color: "" },
                    myth: { color: "" },
                    theory: { color: "" },
                    tradition: { color: "" }
                }
            },
            object: {
                color: "",
                subtypes: {
                    artifact: { color: ""  },
                    weapon: { color: "" },
                    tool: { color: ""  },
                    vehicle: { color: ""  },
                    clothing: { color: ""  },
                    jewelry: { color: ""  },
                    book: { color: ""  },
                    relic:  { color: ""  },
                    ship: { color: "" },
                    currency: { color: "" },
                }
            },
            species: {
                color: "",
                subtypes: {
                    humanoid: { color: ""  },
                    alien: { color: "" },
                    mythical: { color: ""  },
                    animal: { color: ""  },
                    robot: { color: ""  },
                    insect: { color: ""  },
                    aquatic: { color: "" },
                    undead: { color: "" },
                    elemental: { color: "" },
                    avian: { color: "" },
                    reptilian: { color: "" },
                    mammal: { color: "" },
                    fauna: { color: "" },
                    flora: { color: "" },
                }
            },
            story: {
                color: "",
                subtypes: {
                    plotline: { color: ""  },
                    arc: { color: "" },
                    subplot: { color: ""  },
                    theme: { color: ""  },
                    motif: { color: "" },
                    conflict: { color: ""  },
                    resolution: { color: "" },
                    climax: { color: "" },
                    beat: { color: "" },
                }
            },
            path: {
                color: "",
                subtypes: {}
            },
            document: {
                color: "",
                subtypes: {
                    note: { color: ""  },
                    journal: { color: "" },
                    letter: { color: ""  },
                    chapter: { color: ""  },
                    article: { color: ""  },
                    report: { color: "" },
                    transcript: { color: "" },
                    manuscript: { color: "" },
                    scroll: { color: ""  },
                    map: { color: ""  },
                }
            }

        },
        relation: {
            contains: {
                color: "",
                subtypes: {}
            },
            event: {
                color: "",
                subtypes: {}
            },
            family: {
                color: "",
                subtypes: {}
            }

        },
    }
}





function generateDefaultThemesState () {
    return { 
        activeThemeId: 'gwf-dark',
        themes: [
            { id: 'gwf-dark', name: 'GWF Dark', 
                colors: GWF_DARK,
                buildIn: true
            },
            { id: 'gwf-light', name: 'GWF Light', 
                colors: GWF_LIGHT,
                buildIn: true
            }   
        ]
    };
}







module.exports = {
    ID,
    generateDefaultProjectState,
    generateDefaultTypesObject,
    generateDefaultThemesState
}