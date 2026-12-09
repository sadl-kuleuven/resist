import { Component, OnInit, Inject, ElementRef, ViewChild, AfterViewInit, NgZone, HostListener } from '@angular/core';
import { CasesService } from '../../services/cases.service';
import { NutsService } from '../../services/nuts.service';
import { OptionsService } from '../../services/options.service';
import nutsJSON from '../../../assets/nuts-labels.json';
import { DOCUMENT } from '@angular/common';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { FiltersMenuComponent } from '../../components/filters-menu/filters-menu.component';
import { ActivatedRoute } from '@angular/router';

// Import Leaflet library
import * as L from 'leaflet';
import 'leaflet.markercluster';




@Component({
  selector: 'app-main',
  templateUrl: './main.component.html',
  styleUrls: ['./main.component.css']
})
export class MainComponent implements OnInit, AfterViewInit {
  @ViewChild('contentSelect') contentSelectDiv: ElementRef;  // Reference to modal content for "no case selected"

  
 private selectedCaseMarkerLayer: L.LayerGroup = L.layerGroup();
 private hasInitialMapFit = false;
 private userMovedMap = false;
 private mapResizeObserver: any = null;
 // Set when a single pin is clicked on the map: only that location turns red.
 // null = the solution was chosen from a card (or the URL): all its locations turn red.
 private selectedPin: { caseId: string; featureIndex: number } | null = null;

  // Slider and state variables
  simpleSlider = 40;
  doubleSlider = [20, 60];
  state_default = true;
  focus: any;

  // NUTS region labels (loaded from JSON asset)
  nuts: any = nutsJSON;
  nuts0Labels = [];
  nuts1Labels = [];
  nuts2Labels = [];
  nuts3Labels = [];

  // Selected case indices and pagination
  selectedCaseMap = -1;
  selectedIndex = -1;
  pageLength = 3;   // solutions per list page
  // The pinned solution lives in CasesService (so Clear all filters can remove it); these keep the template unchanged.
  get pinnedCase(): any { return this.cs.pinnedCase; }
  set pinnedCase(value: any) { this.cs.pinnedCase = value; }
  pinShow: 'data' | 'tools' | null = null;   // which list is open in the pinned panel

  // Map state and view toggles
  map: L.Map;                         // Leaflet map instance
  mapBounds: L.LatLngBounds = null;
  mapZoom: number = null;
  listMapVisible = 1;                 // 1 = split view, 0 = list only, 2 = map only

  // Flags for collapsing sections in UI
  collapseSelDesc = true;
  collapsePinDesc = true;
  collapseLocSelDesc = true;
  collapseLocPinDesc = true;

  // Map layers for markers and regions
  markersLayer: L.Layer = null;       // Layer for case markers (points)
  geojsonLayer: L.Layer = null;       // Layer for active NUTS regions (polygons/highlights)

  // UI feedback and tooltip messages
  loadingMap = true;
  tooltipMsg = 'For sharing your current view, click here to copy URL to your clipboard';
  showCopiedMsg = false;
  showDownloadMsg = false;

  // Query params handling
  public params = false;
  paramsObj: any = null;

  // Icons mapping for categories (e.g., hazard, solution) – for use in template
  iconsData = {
    'Meteorological geographical features': 'cloud',
    'Environmental monitoring facilities': 'desktop',
    'Population distribution - demography': 'users',
    'Atmospheric conditions': 'thermometer-empty',
    'Natural risk zones': 'info',
    'Transport networks': 'road',
    'Protected sites': 'map-marker',
    'Orthoimagery': 'file-image-o',
    'Elevation': 'area-chart',
    'Land use': 'th-large',
    'Land cover': 'globe',
    'Geology': 'map',
    'Hydrography': 'tint',
    'Soil': 'circle-o',
    'Addresses': 'address-book',
    'Administrative units': 'globe',
    'Cadastral parcels': 'th-large',
    'Geographical grid systems': 'th',
    'Geographical names': 'language',
    'Coordinate reference systems': 'location-arrow',
    'Agricultural and aquaculture facilities': 'map-marker',
    'Area management/restriction/regulation zones and reporting units': 'ban',
    'Bio-geographical regions': 'pagelines',
    'Buildings': 'home',
    'Energy resources': 'globe',
    'Habitats and biotopes': 'map',
    'Human health and safety': 'heartbeat',
    'Mineral resources': 'diamond',
    'Oceanographic geographical features': 'area-chart',
    'Production and industrial facilities': 'industry',
    'Species distribution': 'globe',
    'Sea regions': 'map',
    'Statistical units': 'bar-chart',
    'Utility and governmental services': 'circle-o'
  };

  iconsHazard = {
    'Floods': 'bolt',
    'Droughts': 'tint',
    'Wildfire': 'fire',
    'Heatwaves': 'thermometer-three-quarters',
    'Soil Erosion': 'info'
  };

  iconsSolution = {
    '1 - Water Management and Flood Prevention': 'bars',
    '2 - Community Engagement and Advocacy': 'users',
    '3 - Nature Conservation and Biodiversity': 'leaf',
    '4 - Climate Risk Identification and Adaptation': 'sun-o',
    '5 - Pollution Reduction and Environmental Enhancement': 'arrow-down',
    '6 - Forest Fire Reduction and Management': 'fire-extinguisher',
    '7 - Urban Planning': 'building-o',
    '8 - Other Solutions': 'circle-o-notch'
  };

  // Hazard colours on the cards: the same as the dots in the hazard filter.
  private readonly HAZARD_COLORS: { [name: string]: string } = {
    'Floods': '#295aa8',
    'Droughts': '#d1b762',
    'Wildfire': '#cb5c0d',
    'Heatwaves': '#e01010',
    'Soil Erosion': '#4e11a9'
  };

  hazardColor(hazard: string): string {
    return this.HAZARD_COLORS[String(hazard).trim()] || '#6c757d';
  }

  // Dark text on the light yellow (Droughts), white text on all the darker colours.
  hazardTextColor(hazard: string): string {
    return String(hazard).trim() === 'Droughts' ? '#3b3000' : '#fff';
  }

  // Icon for a solution type, the same one the Solution Types filter uses.
  solutionTypeIcon(type: string): string {
    const t = (this.tas.solutionTypes || []).find(o => o.name.toLowerCase() === String(type).trim().toLowerCase());
    return t ? String(t.icon).trim() : 'cube';
  }

  // Shortens a text to about `max` characters, cutting at a whole word and adding "…".
  shortText(text: string, max = 150): string {
    const t = String(text || '').trim();
    if (t.length <= max) { return t; }
    const cut = t.slice(0, max);
    const space = cut.lastIndexOf(' ');
    return (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.\-–]+$/, '') + '…';
  }

  // Turns one geographic_extent path (e.g. ["FR","FRD","FRD2","FRD22","FR76057"])
  // into "France, Normandie, Haute-Normandie, Seine-Maritime, Barentin".
  // Codes without a known name are skipped, so no empty ", ," or trailing comma appears.
  extentLabel(extent: string[]): string {
    const hashes = [this.ns.nuts0GeometryHash, this.ns.nuts1GeometryHash, this.ns.nuts2GeometryHash, this.ns.nuts3GeometryHash];
    return (extent || [])
      .map(code => {
        const id = (code || '').trim();
        for (const hash of hashes) {
          const f = hash && hash[id];
          if (f && f.properties) {
            return (f.properties.NAME_LATN || f.properties.NUTS_NAME || '').trim();
          }
        }
        return (this.ns.lauNamesHash[id] || '').trim();
      })
      .filter(name => name.length > 0)
      .join(', ');
  }

  constructor(
    public cs: CasesService,
    public ns: NutsService,
    public tas: OptionsService,
    private modalService: NgbModal,
    private filtersComponent: FiltersMenuComponent,
    private route: ActivatedRoute,
    private ngZone: NgZone,
    @Inject(DOCUMENT) private _document: Document
  ) {
    this.loadingMap = true;
    // Parse URL query parameters for state restoration (filters, page, etc.)
    this.route.queryParams.subscribe(params => {
      if (params && Object.keys(params).length > 0) {
        this.cs.clearFilters();
        this.params = true;
        this.paramsObj = params;

        // Restore text filter from URL (if present)
        if (params.txt) {
          this.tas.textFilter = params.txt.replace('+', ' ');
        }

        // Restore geographic (NUTS) filters from URL
        if (params.n0) {
          this.tas.geoExtVisible = false;
          if (typeof params.n0 === 'string') {
            this.ns.nuts0Labels.forEach(n => {
              if (params.n0 === n.NUTS_ID) {
                this.ns.nuts0Active.push(n);
              }
            });
          } else {
            params.n0.forEach(p => {
              this.ns.nuts0Labels.forEach(n => {
                if (p === n.NUTS_ID) {
                  this.ns.nuts0Active.push(n);
                }
              });
            });
          }
        }
        if (params.n1) {
          this.tas.geoExtVisible = false;
          if (typeof params.n1 === 'string') {
            this.ns.nuts1Labels.forEach(n => {
              if (params.n1 === n.NUTS_ID) {
                this.ns.nuts1Active.push(n);
              }
            });
          } else {
            params.n1.forEach(p => {
              this.ns.nuts1Labels.forEach(n => {
                if (p === n.NUTS_ID) {
                  this.ns.nuts1Active.push(n);
                }
              });
            });
          }
        }
        if (params.n2) {
          this.tas.geoExtVisible = false;
          if (typeof params.n2 === 'string') {
            this.ns.nuts2Labels.forEach(n => {
              if (params.n2 === n.NUTS_ID) {
                this.ns.nuts2Active.push(n);
              }
            });
          } else {
            params.n2.forEach(p => {
              this.ns.nuts2Labels.forEach(n => {
                if (p === n.NUTS_ID) {
                  this.ns.nuts2Active.push(n);
                }
              });
            });
          }
        }
        if (params.n3) {
          this.tas.geoExtVisible = false;
          if (typeof params.n3 === 'string') {
            this.ns.nuts3Labels.forEach(n => {
              if (params.n3 === n.NUTS_ID) {
                this.ns.nuts3Active.push(n);
              }
            });
          } else {
            params.n3.forEach(p => {
              this.ns.nuts3Labels.forEach(n => {
                if (p === n.NUTS_ID) {
                  this.ns.nuts3Active.push(n);
                }
              });
            });
          }
        }

        // (Additional URL filter parameters like solutiontype, etc., would be handled here if present)
        // Restore page number if present
        if (params.page) {
          this.cs.pagination = parseInt(params.page, 10);
        }
        // (If a selected case was indicated in URL, handle it here if implemented)
      }
    });
  }

  ngOnInit() {
    // Initialize NUTS label lists for filter menus
    this.nuts.forEach((n: { NUTS_ID: string; CNTR_CODE: any; NAME_LATN: any; NUTS_NAME: any }) => {
      if (n.NUTS_ID.length === 2) {        // NUTS 0 (Countries)
        this.nuts0Labels.push({ ...n, active: false });
      } else if (n.NUTS_ID.length === 3) { // NUTS 1
        this.nuts1Labels.push({ ...n, active: false });
      } else if (n.NUTS_ID.length === 4) { // NUTS 2
        this.nuts2Labels.push({ ...n, active: false });
      } else if (n.NUTS_ID.length > 4) {   // NUTS 3
        this.nuts3Labels.push({ ...n, active: false });
      }
    });
  }

  ngAfterViewInit() {
    // Initialize Leaflet map on the div with id="mapContainer"
    this.ngZone.runOutsideAngular(() => {
      this.map = L.map('mapContainer', {
        zoomControl: true,
        attributionControl: true,   // the map data/tiles must be credited
        preferCanvas: true,
        zoomSnap: 0.25,   // allows in-between zoom levels, so the first view fits the pilot sites tightly
        zoomDelta: 1      // the +/- buttons still zoom one full step
    }).setView([50, 10], 4);
    this.map.setMaxZoom(14);
    this.map.attributionControl.setPrefix(false as any); // hide the "Leaflet" link, keep the data credit
    // Background map: OpenStreetMap. Its colours are softened in styles.scss (.leaflet-tile-pane)
    // so the pins stand out. OpenStreetMap requires the credit line shown bottom-right.
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      updateWhenIdle: true,
      updateWhenZooming: false,
      keepBuffer: 2,
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors'
    }).addTo(this.map);

    // Country borders, drawn as thin lines above the background map and below the pins.
    // assets/country_borders.json is a simplified copy of NUTS_RG_01M_2021_4326_LEVL_0.json (Eurostat),
    // made so panning stays smooth. Display only: clicks pass through to the map.
    fetch('assets/country_borders.json')
      .then(res => res.json())
      .then(borders => {
        L.geoJSON(borders, {
          interactive: false,
          style: () => ({ color: '#4a5560', weight: 0.7, opacity: 0.7, fill: false }),
          attribution: '© EuroGeographics for the administrative boundaries'
        } as any).addTo(this.map);
      })
      .catch(() => { /* borders are optional: the map works without them */ });

    // Once the user drags, scrolls or clicks in the map, stop re-fitting the first view.
    const container = this.map.getContainer();
    ['mousedown', 'wheel', 'touchstart'].forEach(ev =>
      container.addEventListener(ev, () => { this.userMovedMap = true; }, { passive: true }));

    // The map box can change size after the page has loaded (cards and filters appear, the
    // page scrollbar comes and goes). Leaflet must re-measure it; and while the user has not
    // moved the map yet, the first view is fitted again so no pilot site falls off the edge.
    if ((window as any).ResizeObserver) {
      this.mapResizeObserver = new (window as any).ResizeObserver(() => {
        this.map.invalidateSize();
        if (this.hasInitialMapFit && !this.userMovedMap && !this.cs.selectedCase) {
          this.fitToAllPins();
        }
      });
      this.mapResizeObserver.observe(container);
    }
  });

    // If URL provided map bounds (nelat, nelng, swlat, swlng), fit the map to those bounds
    this.setBoundsFromURL();

    // Add initial markers and region highlights (if data already available)
    this.refreshMapLayers();

    // Region shapes are downloaded on first use: shade them as soon as they arrive.
    this.ns.activeGeometryChange.subscribe(() => this.refreshRegionLayer());

    // Listen for changes in filtered cases to update map markers and highlights
   this.cs.filteredCasesChange.subscribe(filteredCases => {
    this.tooltipMsg = 'For sharing your current view, click here to copy URL to your clipboard';
    this.loadingMap = true;
    this.refreshMapLayers();
    this.loadingMap = false;

    this.cs.resetMapView.subscribe(reset => {
  if (!reset || !this.map) return;

  this.hasInitialMapFit = false;
  this.refreshMapLayers();

  this.cs.resetMapView.next(false);
});



  // ✅ Auto-select case from URL
    const selectedId = this.route.snapshot.queryParamMap.get('sc');
    if (selectedId && !this.cs.selectedCase) {
      const found = filteredCases.find(c => c._id?.$oid === selectedId);
      if (found) {
        this.cs.selectedCase = found;
        this.updateMarkerSel();
        setTimeout(() => this.zoomToSelectedCase(), 300);
    }
  }
});

// ✅ 4. Handle resize / DevTools / mobile
window.addEventListener('resize', () => {
  if (!this.map) return;
  this.map.invalidateSize();
});

  



/*
    // Handle map zoom end: update bounds/zoom and filter cases by map extent
    this.map.on('zoomend', () => {
      if (this.listMapVisible !== 0) {
        this.mapBounds = this.map.getBounds();
        this.mapZoom = this.map.getZoom();
        this.cs.filterByMapExtent(this.mapBounds);
        // Remove current markers/regions for a clean update (will be re-added via filteredCasesChange event)
        if (this.markersLayer) {
          this.map.removeLayer(this.markersLayer);
          this.markersLayer = null;
        }
        if (this.geojsonLayer) {
          this.map.removeLayer(this.geojsonLayer);
          this.geojsonLayer = null;
        }
      }
    });

    // Handle map move end: update bounds/zoom and filter cases by map extent
    this.map.on('moveend', () => {
      if (this.listMapVisible !== 0) {
        this.mapBounds = this.map.getBounds();
        this.mapZoom = this.map.getZoom();
        this.cs.filterByMapExtent(this.mapBounds);
        if (this.markersLayer) {
          this.map.removeLayer(this.markersLayer);
          this.markersLayer = null;
        }
        if (this.geojsonLayer) {
          this.map.removeLayer(this.geojsonLayer);
          this.geojsonLayer = null;
        }
      }
    });

    */

    

    // Add custom control button to zoom to selected case bounds
    const zoomToCaseControl = new L.Control({ position: 'topright' }) as L.Control;
    zoomToCaseControl.onAdd = (map: L.Map) => {
      const controlDiv = L.DomUtil.create('div', 'leaflet-bar leaflet-control');
      const controlBtn = L.DomUtil.create('a', '', controlDiv) as HTMLAnchorElement;  // 👈 Cast as anchor
      controlBtn.href = '#';  // ✅ Now this works
      controlBtn.title = 'Zoom to selected case';
      controlBtn.innerHTML = `<i class="fa fa-crosshairs"></i>`;
      // Clicks/double-clicks on the button must not also pan or zoom the map underneath
      L.DomEvent.disableClickPropagation(controlDiv);
      // Prevent clicks from propagating to the map (so map drag is not triggered)
      L.DomEvent.on(controlBtn, 'click', (evt: Event) => {
      L.DomEvent.stopPropagation(evt);
      L.DomEvent.preventDefault(evt);

      if (this.cs.selectedCase) {
        // The red pins are already on the map (see refreshMapLayers); zoom in close to them.
        this.zoomToSelectedCase(this.CROSSHAIR_ZOOM);
      } else {
        this.modalService.open(this.contentSelectDiv, { size: 'sm' });
      }
    });
      return controlDiv;
    };
    zoomToCaseControl.addTo(this.map);
  }

  /** After changing list page, bring the top of the list into view (only if it has scrolled out of sight). */
  scrollListToTop(): void {
    setTimeout(() => {
      const el = document.getElementById('resistList');
      const top = el ? el.getBoundingClientRect().top : 0;
      if (el && top < 0) {
        // Instant jump: a smooth scroll gets cut off while the new cards are being drawn
        window.scrollTo({ top: window.scrollY + top - 8, behavior: 'auto' });
      }
    }, 50);
  }

  /** "Clear all filters" button shown in the list when nothing matches. */
  clearAllFromList(): void {
    this.filtersComponent.resetAllFilters();
  }

  // --- Map marker settings: change colours / zoom levels here --- //
  private readonly PIN_COLOR = '#0c5ba6';          // normal pins (blue, same as clusters in styles.scss)
  private readonly PIN_SELECTED_COLOR = '#d62b2b'; // selected solution (red)
  private readonly SELECTED_ZOOM = 9;              // zoom for a solution with one pin
  private readonly SELECTED_MAX_ZOOM = 9;          // closest zoom when fitting several pins
  private readonly CROSSHAIR_ZOOM = 12;            // "Zoom to selected case" button zooms in closer
  private readonly REGION_COLOR = '#0c5ba6';       // shading of the region chosen in Administrative Level (RESIST blue)
  private lastRegionKey = '';                      // region selection last zoomed to

  /** A map pin drawn as SVG, so its colour can be set in code (no image files needed). */
  private pinIcon(color: string, selected = false): L.DivIcon {
    const w = selected ? 30 : 24;
    const h = selected ? 44 : 36;
    return L.divIcon({
      className: selected ? 'map-pin map-pin-selected' : 'map-pin',
      html: `<svg width="${w}" height="${h}" viewBox="0 0 24 36" xmlns="http://www.w3.org/2000/svg">
               <path d="M12 0C5.4 0 0 5.4 0 12c0 9 12 24 12 24s12-15 12-24C24 5.4 18.6 0 12 0z"
                     fill="${color}" stroke="#fff" stroke-width="1.5"/>
               <circle cx="12" cy="12" r="4.5" fill="#fff"/>
             </svg>`,
      iconSize: [w, h],
      iconAnchor: [w / 2, h],
      tooltipAnchor: [0, -h]
    });
  }

  /**
   * Zoom the map so all pins of the selected solution are in view.
   * `zoom` is the closest zoom allowed (selecting a solution uses SELECTED_ZOOM, the crosshair button CROSSHAIR_ZOOM).
   */
  /** First view: just the area with pilot sites (about Portugal to northern Norway/Finland). */
  private fitToAllPins(): void {
    const group = this.markersLayer as any;
    if (!this.map || !group || !group.getBounds) { return; }
    const bounds = group.getBounds();
    if (!bounds || !bounds.isValid()) { return; }
    this.map.fitBounds(bounds, { padding: [16, 16], maxZoom: 6, animate: false });
  }

  private zoomToSelectedCase(zoom: number = this.SELECTED_ZOOM): void {
    if (!this.map || !this.cs.selectedCase) return;
    const layer = this.selectedCaseMarkerLayer as L.FeatureGroup;
    const markers = layer ? layer.getLayers() as L.Marker[] : [];
    if (markers.length === 0) return;

    this.map.invalidateSize();
    if (markers.length === 1) {
      this.map.setView(markers[0].getLatLng(), zoom, { animate: true });
    } else {
      this.map.fitBounds(layer.getBounds(), { padding: [60, 60], maxZoom: Math.max(zoom, this.SELECTED_MAX_ZOOM), animate: true });
    }
  }


  /** 
   * Update (or initialize) the map markers and region highlight layers 
   * based on the current filtered cases and active NUTS regions.
   */
    /**
   * Update (or initialize) the map markers and region highlight layers
   * based on the current filtered cases and active NUTS regions.
   */
    /**
   * Update (or initialize) the map markers and region highlight layers
   * based on the current filtered cases and active NUTS regions.
   */
  private refreshMapLayers(): void {
    // Remove existing markers layer and region layer (if any) before adding new ones
    if (this.markersLayer) {
      this.map.removeLayer(this.markersLayer);
      this.markersLayer = null;
    }
    if (this.geojsonLayer) {
      this.map.removeLayer(this.geojsonLayer);
      this.geojsonLayer = null;
    }
    if (this.selectedCaseMarkerLayer) {
      this.map.removeLayer(this.selectedCaseMarkerLayer);
    }

    // If there are filtered cases, add them as markers on the map
      if (this.cs.filteredCases && this.cs.filteredCases.length > 0) {
     // Blue pins of all solutions go into clusters, so the map stays readable.
     // A cluster shows the number of SOLUTIONS in it (not pins: one solution can have many pins).
     const solutionsIn = (cluster: any): number =>
       new Set((cluster.getAllChildMarkers() as any[]).map(m => m.options.caseId)).size;

     const clusterGroup = L.markerClusterGroup({
       maxClusterRadius: 60,            // larger = neighbouring groups merge instead of overlapping
       spiderfyOnMaxZoom: true,
       showCoverageOnHover: false,
       zoomToBoundsOnClick: true,
       spiderLegPolylineOptions: { weight: 1.5, color: '#666', opacity: 0.7 },
       iconCreateFunction: (cluster) => {
         const count = solutionsIn(cluster);
         // One colour; the circle size shows how many solutions are there.
         const size = count < 10 ? 'small' : count < 25 ? 'medium' : 'large';
         const px = count < 10 ? 40 : count < 25 ? 50 : 60;
         return L.divIcon({
           html: `<div class="custom-cluster">${count}</div>`,
           className: `custom-cluster-icon cluster-${size}`,
           iconSize: L.point(px, px)
         });
       }
     });

     // Hovering a cluster tells how many solutions it holds.
     clusterGroup.on('clustermouseover', (e: any) => {
       const solutions = solutionsIn(e.layer);
       const text = solutions === 1 ? '1 solution here' : `${solutions} solutions here`;
       e.layer.bindTooltip(`${text}<br><small>Click to zoom in</small>`, { direction: 'top', offset: [0, -16] }).openTooltip();
     });
     clusterGroup.on('clustermouseout', (e: any) => e.layer.closeTooltip());

     // Red pins of the selected solution stay outside the clusters, on top of everything.
     const selectedGroup = L.featureGroup();
     const selectedId = this.cs.selectedCase?._id?.$oid;

   this.cs.filteredCases.forEach((c, index) => {
  if (c.features && c.features.length > 0) {

    c.features.forEach((f, featureIndex) => {
      if (
        !f.geometry ||
        f.geometry.type !== 'Point' ||
        !Array.isArray(f.geometry.coordinates) ||
        f.geometry.coordinates.length < 2
      ) {
        return;
      }

      const lon = f.geometry.coordinates[0];
      const lat = f.geometry.coordinates[1];

      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        return;
      }

      const latlng = L.latLng(lat, lon);
      const caseId = c._id?.$oid;
      const pin = this.selectedPin;
      const isSelected = !!selectedId && selectedId === caseId &&
        (!pin || pin.caseId !== caseId || pin.featureIndex === featureIndex);
      const place = (f.properties?.NAME_LATN || f.properties?.NUTS_NAME || '').trim();

      const marker = L.marker(latlng, {
        icon: this.pinIcon(isSelected ? this.PIN_SELECTED_COLOR : this.PIN_COLOR, isSelected),
        zIndexOffset: isSelected ? 1000 : 0,
        caseId: c._id?.$oid
      } as L.MarkerOptions)
        .bindTooltip(
          `<b>${c.solution_name}</b>` + (place ? `<br><small>${place}</small>` : ''),
          { direction: 'top', className: 'map-pin-tooltip' }
        );

      marker.on('click', () => {
        // Clicking the pin of the solution that is already selected: keep the map exactly as it is.
        if (isSelected) {
          return;
        }
        this.ngZone.run(() => {
          this.cs.selectedCase = c;
          this.selectedIndex = index;
          this.selectedPin = { caseId, featureIndex }; // only this location turns red
          this.updateMarkerSel();
          // Clicking a pin never zooms out: if we are already zoomed in, just centre on the clicked pin.
          if (this.map.getZoom() >= this.SELECTED_ZOOM) {
            this.map.panTo(latlng, { animate: true });
          } else {
            this.zoomToSelectedCase();
          }
        });
      });

      if (isSelected) {
        selectedGroup.addLayer(marker);
      } else {
        clusterGroup.addLayer(marker);
      }
    });
  }
});

    this.map.addLayer(clusterGroup);
    this.markersLayer = clusterGroup;
    this.selectedCaseMarkerLayer = selectedGroup.addTo(this.map);

    
    // Adjust map bounds to fit the new cluster group
    if (clusterGroup.getLayers().length > 0) {
      setTimeout(() => {
        if (!this.markersLayer) return;
        
        const bounds = clusterGroup.getBounds();
        if (!bounds || !bounds.isValid()) return;
        
        this.map.invalidateSize();

       // Only fit once on first load
       if (!this.hasInitialMapFit) {
        this.fitToAllPins();
        this.hasInitialMapFit = true;
        this.userMovedMap = false;
      }
    }, 0);
  }
 }

    this.refreshRegionLayer();
  }

  /**
   * Bounds of the parts of the shapes that lie in Europe, so that e.g. France is not zoomed out
   * to include its overseas regions. Null when no part is in Europe.
   */
  private europeanBounds(features: any[]): L.LatLngBounds | null {
    const europe = L.latLngBounds([27, -32], [72, 45]);
    let result: L.LatLngBounds = null;
    features.forEach(f => {
      const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      polys.forEach(poly => {
        const b = L.latLngBounds(poly[0].map((p: number[]) => [p[1], p[0]] as [number, number]));
        if (europe.contains(b.getCenter())) {
          result = result ? result.extend(b) : b;
        }
      });
    });
    return result;
  }

  /**
   * Shade the regions chosen in the Administrative Level filter (country, region, sub-region,
   * province) and, when the choice has changed, zoom the map to them.
   * Called after every filter change and again when the region shapes finish downloading.
   */
  private refreshRegionLayer(): void {
    if (!this.map) { return; }
    if (this.geojsonLayer) {
      this.map.removeLayer(this.geojsonLayer);
      this.geojsonLayer = null;
    }
    const geometry = this.ns.nutsActiveGeometry;
    if (!geometry || !geometry.features || geometry.features.length === 0) {
      this.lastRegionKey = '';            // nothing chosen: choosing the same region again zooms again
      return;
    }

    const layer = L.geoJSON(geometry as GeoJSON.FeatureCollection, {
      interactive: false,                 // clicks go to the pins and the map underneath
      style: () => ({ color: this.REGION_COLOR, weight: 2, fillColor: this.REGION_COLOR, fillOpacity: 0.12 })
    } as any);
    layer.addTo(this.map);
    this.geojsonLayer = layer;

    const key = this.ns.activeRegionKey();
    if (key !== this.lastRegionKey) {   // only zoom when the chosen regions change
      this.lastRegionKey = key;
      const bounds = this.europeanBounds(geometry.features) || layer.getBounds();
      if (bounds.isValid()) {
        this.map.fitBounds(bounds, { padding: [20, 20], maxZoom: 9, animate: true });
        this.userMovedMap = true;         // keep this view: don't re-fit to all pins on resize
      }
    }
  }

  /**
   * If map bounds (north-east and south-west coordinates) are provided in URL parameters, 
   * fit the map view to those bounds. Also restore pagination if present.
   */
  private setBoundsFromURL(): void {
    if (this.paramsObj && this.paramsObj.nelat && this.paramsObj.nelng && this.paramsObj.swlat && this.paramsObj.swlng) {
      const ne = [parseFloat(this.paramsObj.nelat), parseFloat(this.paramsObj.nelng)] as [number, number];
      const sw = [parseFloat(this.paramsObj.swlat), parseFloat(this.paramsObj.swlng)] as [number, number];
      this.map.fitBounds([ sw, ne ]);
    }
    // (Pagination restored in constructor if provided; selected case could be handled here if needed)
  }


  // --- UI Interaction Methods --- //

  updateModels() {
    // Trigger filtering when geographic region filters are removed (to refresh list/map)
    this.ns.nuts0Active = [...this.ns.nuts0Active];
    this.ns.nuts1Active = [...this.ns.nuts1Active];
    this.ns.nuts2Active = [...this.ns.nuts2Active];
    this.ns.nuts3Active = [...this.ns.nuts3Active];
    this.cs.filterByGeoExtent();
  }

    clickCard(i: number) {
    // User clicks a case card in the list -> select that case and update map/list state
    this.tooltipMsg = 'For sharing your current view, click here to copy URL to your clipboard';
    const caseIndex = i + (this.cs.pagination - 1) * this.pageLength;
    this.cs.selectedCase = this.cs.filteredCases[caseIndex];
    this.selectedIndex = caseIndex; // Set selectedIndex here
    this.selectedPin = null; // chosen from the card: all locations of the solution turn red

    this.updateMarkerSel(); // redraws the pins: the selected solution turns red
    this.zoomToSelectedCase(); // then zoom to all of its pins
  }

  changePageToSelected() {
    // If a case is selected, change pagination so that the selected case's page is shown
    if (this.cs.selectedCase != null) {
      let caseI = 0;
      this.cs.filteredCases.forEach(element => {
        caseI++;
        if (element.featureIndex === this.cs.selectedCase.featureIndex) {
          this.cs.pagination = Math.ceil(caseI / this.pageLength);
        }
      });
    }
  }

  /** Maximise / minimise map or list. The map box changes size, so Leaflet must re-measure it
   *  (otherwise only the old-sized area gets tiles and the rest stays grey). */
  setListMapVisible(mode: number) {
    this.listMapVisible = mode;
    if (mode === 0 || !this.map) return;
    setTimeout(() => {
      const center = this.map.getCenter();
      this.map.invalidateSize();
      this.map.setView(center, this.map.getZoom(), { animate: false }); // same place stays in the middle
    }, 0);
  }

  // ---------- Solution details side panel ----------
  detailTab: 'overview' | 'data' | 'tools' = 'overview';
  expandedTools: { [index: number]: boolean } = {};
  readonly ecosystemGroups = ['Regulation and maintenance', 'Provisioning', 'Cultural'];
  readonly toolGroups = ['Mapping and visualisation', 'Software and modelling', 'Planning and management documents', 'Data management platforms'];
  private detailsForId: string | null = null;

  // Width of the side panel: from the right edge of the map to the right edge of the window,
  // so the panel covers the list but never the map.
  detailPanelWidth = 520;

  @HostListener('window:resize')
  updateDetailPanelWidth(): void {
    const mapEl = document.getElementById('mapContainer');
    const right = mapEl ? mapEl.getBoundingClientRect().right : 0;
    const viewport = document.documentElement.clientWidth || window.innerWidth; // without the page scrollbar
    const free = Math.round(viewport - right);
    const min = Math.min(460, viewport);   // never too narrow to read
    this.detailPanelWidth = Math.max(min, Math.min(free, viewport));
  }

  /** Back to the Overview tab whenever a different solution is opened. */
  private resetDetailsIfNewSolution(): void {
    this.updateDetailPanelWidth();
    const id = this.cs.selectedCase?._id?.$oid ?? null;
    if (id !== this.detailsForId) {
      this.detailsForId = id;
      this.detailTab = 'overview';
      this.expandedTools = {};
    }
  }

  closeDetails(): void {
    this.cs.selectedCase = null;
    this.selectedIndex = -1;
    this.selectedPin = null;
    this.updateMarkerSel();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.cs.selectedCase && !this.modalService.hasOpenModals()) {
      this.ngZone.run(() => this.closeDetails());
    }
  }

  /** True when any of the sub-lists (e.g. ecosystem_service groups) has an entry. */
  hasAny(groups: any[][]): boolean {
    return Array.isArray(groups) && groups.some(g => Array.isArray(g) && g.length > 0);
  }

  // Country of a solution, from the first code of its geographic extent (NUTS uses EL for Greece, UK for the UK).
  private static readonly COUNTRY_NAMES: { [code: string]: string } = {
    AT: 'Austria', BE: 'Belgium', BG: 'Bulgaria', CH: 'Switzerland', CY: 'Cyprus', CZ: 'Czechia', DE: 'Germany',
    DK: 'Denmark', EE: 'Estonia', EL: 'Greece', ES: 'Spain', FI: 'Finland', FR: 'France', HR: 'Croatia',
    HU: 'Hungary', IE: 'Ireland', IS: 'Iceland', IT: 'Italy', LT: 'Lithuania', LU: 'Luxembourg', LV: 'Latvia',
    MT: 'Malta', NL: 'Netherlands', NO: 'Norway', PL: 'Poland', PT: 'Portugal', RO: 'Romania', SE: 'Sweden',
    SI: 'Slovenia', SK: 'Slovakia', UK: 'United Kingdom'
  };

  countryName(c: any): string {
    const codes = new Set<string>();
    (c?.geographic_extent || []).forEach((e: string[]) => {
      const code = String((e && e[0]) || '').trim().toUpperCase().slice(0, 2);
      if (code) { codes.add(code); }
    });
    return Array.from(codes).map(code => MainComponent.COUNTRY_NAMES[code] || code).join(', ');
  }

  // "Karlshamn,Sölvesborg" -> "Karlshamn, Sölvesborg"
  pilotLabel(name: string): string {
    return String(name || '').split(',').map(p => p.trim()).filter(Boolean).join(', ');
  }

  /** Web addresses of a tool or data source. The data stores either one text or a list (sometimes several). */
  linksOf(link: any): string[] {
    const list = Array.isArray(link) ? link : [link];
    return list
      .reduce((all: string[], l: any) => all.concat(String(l || '').split(/[\s,;]+/)), [])
      .map((l: string) => l.trim())
      .filter((l: string) => /^https?:\/\//i.test(l));
  }

  /** Label for one of several links: the site name, plus the page name when two links share a site (e.g. "hec.usace.army.mil/hec-ras"). */
  linkLabel(url: string, all: string[]): string {
    const host = this.linkHost(url);
    if (all.filter(u => this.linkHost(u) === host).length < 2) { return host; }
    try {
      const page = new URL(url).pathname.split('/').filter(Boolean).pop();
      return page ? host + '/' + page : host;
    } catch (e) { return host; }
  }

  /** Short label for a link, e.g. "qgis.org". */
  linkHost(url: string): string {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return 'Link'; }
  }

  goalText(goal: any): string {
    return this.tas.solutionGoalExpanded?.[String(goal)] || '';
  }

  isEmail(text: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(text || '').trim());
  }

  updateMarkerSel() {
    this.resetDetailsIfNewSolution();
    // Update marker collections in CasesService and adjust pagination for selected case
    this.cs.addMarkersCollection();
    this.changePageToSelected();
    this.refreshMapLayers();
    this.collapseSelDesc = true;
    this.collapsePinDesc = true;
    this.collapseLocSelDesc = true;
    this.collapseLocPinDesc = true;
  }

  openModalAbout(content: any) {
    // Open "About" modal dialog
    this.modalService.open(content, { size: 'lg' });
  }

  openModalWarning(content: any) {
    // Handle pinning/unpinning of a case with a warning modal if needed
    if (this.pinnedCase != null) {
      // A case is already pinned, prompt user (content might contain a warning message)
      this.modalService.open(content, { size: 'sm' });
    } else {
      // Pin the currently selected case
      this.pinnedCase = this.cs.selectedCase;
      this.pinShow = null;
      this.cs.selectedCase = null;
      this.updateMarkerSel();
    }
  }

  shareState() {
    // Copy current filter and map state to URL (for sharing)
    this.filtersComponent.copyURLConfig(this.cs.selectedCase, this.pinnedCase, this.mapBounds, this.mapZoom);
    this.tooltipMsg = 'URL copied to your clipboard!';
    this.showCopiedMsg = true;
    setTimeout(() => { this.showCopiedMsg = false; }, 2000);
  }

  /** What the download buttons export: the selected solution if there is one, otherwise all filtered solutions. */
  private casesToExport(): { cases: any[]; fileName: string } {
    const sel = this.cs.selectedCase;
    if (sel) {
      const slug = String(sel.solution_name || 'solution')
        .normalize('NFD').replace(/[̀-ͯ]/g, '')
        .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
      return { cases: [sel], fileName: `resist-solution-${slug}` };
    }
    return { cases: this.cs.filteredCases, fileName: 'resist-filtered-cases' };
  }

  dowloadCasesJSON() {
    // Export the selected solution (or all filtered ones) as JSON, without the internal map fields
    this.showDownloadMsg = true;
    const { cases, fileName } = this.casesToExport();
    const clean = cases.map(({ features, featureIndex, ...rest }) => rest);
    const sJson = JSON.stringify(clean, null, 2);
    const blob = new Blob([sJson], { type: 'application/json' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileName}.json`;
    // If Safari, target blank to download with random filename
    if (navigator.userAgent.indexOf('Safari') !== -1 && navigator.userAgent.indexOf('Chrome') === -1) {
      a.setAttribute('target', '_blank');
    }
    a.click();
    setTimeout(() => {
      this.showDownloadMsg = false;
      window.URL.revokeObjectURL(url);
      a.remove();
    }, 2000);
  }

  dowloadCasesCSV() {
    // Export the selected solution (or all filtered ones) as CSV.
    // Every value is quoted and inner quotes doubled, so commas, quotes and line breaks
    // inside a text never split it into extra columns. Lists inside one cell are separated by "; ".
    this.showDownloadMsg = true;
    const { cases, fileName } = this.casesToExport();

    const q = (v: any) => '"' + (v === null || v === undefined ? '' : String(v)).replace(/"/g, '""') + '"';
    const flatten = (v: any): any[] => (Array.isArray(v) ? [].concat(...v.map(flatten)) : [v]);
    const list = (v: any) => flatten(v)
      .map(x => (x === null || x === undefined ? '' : String(x).trim()))
      .filter(x => x !== '')
      .join('; ');

    const header = [
      'SOLUTION_NAME', 'PILOT_NAME', 'REGION_NAME', 'PROJECT_AFFILIATION', 'SOLUTION_STATUS',
      'REGION_HAZARDS', 'DESCRIPTION', 'LOCATIONS', 'GEOGRAPHIC_EXTENT_CODES', 'SOLUTION_TYPE',
      'SOLUTION_GOALS', 'ECOSYSTEM_SERVICES', 'DATA_CATEGORIES', 'TOOLS_PLATFORMS', 'DATA', 'TOOLS'
    ];

    const rows = cases.map(c => {
      const extents: string[][] = c.geographic_extent || [];
      return [
        c.solution_name,
        c.pilot_name,
        c.region_name,
        c.project_affiliation,
        c.solution_status,
        list(c.region_hazard_level),
        c.description,
        extents.map(e => this.extentLabel(e)).filter(Boolean).join('; '),
        extents.map(e => e.filter(Boolean).join('-')).join('; '),
        list(c.solution_type),
        list(c.solution_goals),
        list(c.ecosystem_service),
        list(c.data_categories),
        list(c.tools_platforms),
        (c.data || []).map(d =>
          [d.type && `Type: ${d.type}`, d.format && `Format: ${d.format}`, d.provider && `Provider: ${d.provider}`,
           d.contact && `Contact: ${d.contact}`, this.linksOf(d.link).length && `Link: ${this.linksOf(d.link).join(' ')}`].filter(Boolean).join(', ')).join(' | '),
        (c.tools || []).map(t =>
          [t.name, this.linksOf(t.link).length && `Link: ${this.linksOf(t.link).join(' ')}`, t.contact && `Contact: ${t.contact}`].filter(Boolean).join(', ')).join(' | ')
      ].map(q).join(',');
    });

    // The BOM makes Excel open the file as UTF-8 (so names like Andøy or Etelä-Suomi show correctly).
    const csv = '﻿' + [header.map(q).join(','), ...rows].join('\r\n') + '\r\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileName}.csv`;
    if (navigator.userAgent.indexOf('Safari') !== -1 && navigator.userAgent.indexOf('Chrome') === -1) {
      a.setAttribute('target', '_blank');
    }
    a.click();
    setTimeout(() => {
      this.showDownloadMsg = false;
      window.URL.revokeObjectURL(url);
      a.remove();
    }, 2000);
  }
}
