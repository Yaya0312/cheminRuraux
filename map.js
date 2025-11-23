// Map Logic
let map = null;
let pathLayerGroup = null;

const MAP_CONFIG = {
    defaultCenter: [46.603354, 1.888334], // Center of France
    defaultZoom: 6,
    tileLayerUrl: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
};

function initMap() {
    if (map) return; // Already initialized

    map = L.map('map-container').setView(MAP_CONFIG.defaultCenter, MAP_CONFIG.defaultZoom);

    // Base Layer: OSM
    const osmLayer = L.tileLayer(MAP_CONFIG.tileLayerUrl, {
        attribution: MAP_CONFIG.attribution
    }).addTo(map);

    // Overlay: Cadastre IGN
    const cadastreLayer = L.tileLayer.wms('https://data.geopf.fr/wms-r/wms', {
        layers: 'CADASTRALPARCELS.PARCELLAIRE_EXPRESS',
        format: 'image/png',
        transparent: true,
        version: '1.3.0',
        styles: '',
        attribution: "© IGN - GeoPortail"
    });

    // Base Layer: Satellite (IGN)
    const satelliteLayer = L.tileLayer.wms('https://data.geopf.fr/wms-r/wms', {
        layers: 'ORTHOIMAGERY.ORTHOPHOTOS',
        format: 'image/jpeg',
        version: '1.3.0',
        styles: '',
        attribution: "© IGN - GeoPortail"
    });

    pathLayerGroup = L.layerGroup().addTo(map);

    // Layer Control
    const baseMaps = {
        "Plan (OSM)": osmLayer,
        "Satellite (IGN)": satelliteLayer
    };

    const overlayMaps = {
        "Cadastre (IGN)": cadastreLayer,
        "Analyse des Chemins": pathLayerGroup
    };

    L.control.layers(baseMaps, overlayMaps, { position: 'topright' }).addTo(map);

    // Try to get user location
    if ("geolocation" in navigator) {
        navigator.geolocation.getCurrentPosition(position => {
            map.setView([position.coords.latitude, position.coords.longitude], 14);
        });
    }
}

async function fetchPathsInView() {
    if (!map) return;

    const currentZoom = map.getZoom();
    if (currentZoom < 14) {
        alert("Zone trop large. Veuillez zoomer davantage pour analyser les chemins (Zoom min: 14).");
        return;
    }

    const bounds = map.getBounds();
    const bbox = `${bounds.getSouth()},${bounds.getWest()},${bounds.getNorth()},${bounds.getEast()}`;

    // Overpass API Query
    // We look for highways that are likely relevant
    const query = `
        [out:json][timeout:25];
        (
          way["highway"~"residential|unclassified|tertiary|track|path|service"](${bbox});
        );
        out body;
        >;
        out skel qt;
    `;

    const btn = document.getElementById('analyze-btn');
    const originalText = btn.innerHTML;
    btn.innerHTML = '<span class="icon">⏳</span> Chargement...';
    btn.disabled = true;

    try {
        const response = await fetch('https://overpass-api.de/api/interpreter', {
            method: 'POST',
            body: query
        });

        if (!response.ok) throw new Error('Network response was not ok');

        const data = await response.json();

        // Safety check for data size
        if (data.elements.length > 5000) {
            alert("Trop de chemins trouvés (" + data.elements.length + " éléments). Veuillez zoomer davantage.");
            renderPaths(data, 2000); // Render partial or just return
        } else {
            renderPaths(data);
        }

    } catch (error) {
        console.error('Error fetching paths:', error);
        alert("Erreur lors de la récupération des données. La zone est peut-être trop grande ou l'API est surchargée.");
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
}

function renderPaths(data, limit = null) {
    pathLayerGroup.clearLayers();

    // Helper to convert Overpass JSON to Leaflet friendly format
    const nodes = {};
    data.elements.forEach(el => {
        if (el.type === 'node') {
            nodes[el.id] = [el.lat, el.lon];
        }
    });

    let count = 0;
    for (const el of data.elements) {
        if (limit && count >= limit) break;

        if (el.type === 'way' && el.nodes) {
            const latlngs = el.nodes.map(id => nodes[id]).filter(n => n);
            if (latlngs.length < 2) continue;

            const tags = el.tags || {};
            const style = getPathStyle(tags);

            const polyline = L.polyline(latlngs, style).bindPopup(createPopupContent(tags));
            pathLayerGroup.addLayer(polyline);
            count++;
        }
    }

    if (limit && count >= limit) {
        alert(`Affichage limité aux ${limit} premiers chemins pour préserver les performances.`);
    }
}

function getPathStyle(tags) {
    const highway = tags.highway;
    const access = tags.access;

    // Chemin d'Exploitation (Privé / Agricole)
    // Criteria: access=private OR access=agricultural OR access=forestry OR access=destination
    if (['private', 'no', 'agricultural', 'forestry', 'destination'].includes(access)) {
        return { color: '#ef4444', weight: 3, opacity: 0.8, dashArray: '5, 5' }; // Red dashed
    }

    // Chemin Rural (Public mais non revêtu)
    // Criteria: highway=track OR path AND NO private access
    if (highway === 'track' || highway === 'path') {
        return { color: '#d97706', weight: 3, opacity: 0.8 }; // Brown solid
    }

    // Voie Communale (Probable)
    // Criteria: residential, unclassified, tertiary
    if (['residential', 'unclassified', 'tertiary', 'service'].includes(highway)) {
        return { color: '#3b82f6', weight: 4, opacity: 0.8 }; // Blue solid
    }

    return { color: '#9ca3af', weight: 2, opacity: 0.5 }; // Default
}

function createPopupContent(tags) {
    let type = "Inconnu";
    if (tags.highway === 'track') type = "Piste / Chemin (Agricole/Forestier)";
    else if (tags.highway === 'path') type = "Sentier";
    else if (tags.highway === 'residential') type = "Rue Résidentielle";
    else if (tags.highway === 'unclassified') type = "Route Mineure";

    let html = `<strong>Type OSM:</strong> ${tags.highway}<br>`;
    if (tags.name) html += `<strong>Nom:</strong> ${tags.name}<br>`;
    if (tags.surface) html += `<strong>Surface:</strong> ${tags.surface}<br>`;
    if (tags.access) html += `<strong>Accès:</strong> ${tags.access}<br>`;

    html += `<br><em>Interprétation probable :</em><br>`;

    const access = tags.access;

    if (['private', 'no', 'agricultural', 'forestry', 'destination'].includes(access)) {
        html += "🔴 <strong>Chemin d'Exploitation / Privé</strong><br><small>Accès restreint détecté.</small>";
    } else if (['track', 'path'].includes(tags.highway)) {
        html += "🟠 <strong>Chemin Rural</strong><br><small>Chemin non revêtu, accès public présumé.</small>";
    } else {
        html += "🔵 <strong>Voie Communale (Probable)</strong><br><small>Route goudronnée ou résidentielle.</small>";
    }

    return html;
}

// Event Listeners
document.getElementById('analyze-btn').addEventListener('click', fetchPathsInView);

document.getElementById('map-search-btn').addEventListener('click', searchCommune);
document.getElementById('map-search-input').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') searchCommune();
});

async function searchCommune() {
    const input = document.getElementById('map-search-input');
    const query = input.value.trim();

    if (!query) return;

    const btn = document.getElementById('map-search-btn');
    const originalContent = btn.innerHTML;
    btn.innerHTML = '⏳';
    btn.disabled = true;

    try {
        // Use Nominatim API for geocoding
        const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&countrycodes=fr&limit=1`);

        if (!response.ok) throw new Error('Network response was not ok');

        const data = await response.json();

        if (data && data.length > 0) {
            const result = data[0];
            const lat = parseFloat(result.lat);
            const lon = parseFloat(result.lon);

            // Fly to the location
            map.flyTo([lat, lon], 14, {
                duration: 1.5
            });

            // Clear previous paths as we moved
            pathLayerGroup.clearLayers();

        } else {
            alert("Commune non trouvée. Essayez de préciser le nom.");
        }

    } catch (error) {
        console.error('Error searching commune:', error);
        alert("Erreur lors de la recherche.");
    } finally {
        btn.innerHTML = originalContent;
        btn.disabled = false;
    }
}
