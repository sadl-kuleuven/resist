import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';
import nutsJSON from '../../assets/nuts-labels-sorted.json';
import nutsJSONFeatures from '../../assets/NUTS_LB_2021_3035.json';
// RESIST pilot sites: custom points (not Eurostat NUTS). Add new pilot locations here, not in NUTS_LB.
import pilotPointsJSON from '../../assets/pilot_points.json';
import lauLevel from '../../assets/LAU_CODES.json';

@Injectable({
  providedIn: 'root'
})
export class NutsService {

  nuts = nutsJSON;
  nutsFeatures = nutsJSONFeatures;
  nuts0Labels = [];
  nuts1Labels = [];
  nuts2Labels = [];
  nuts3Labels = [];

  nuts0Active = [];
  nuts1Active = [];
  nuts2Active = [];
  nuts3Active = [];

  nutsActiveGeometry = {
    'type': 'FeatureCollection',
    'features': []
  };

  // Region shapes for the Administrative Level filter: light copies of the Eurostat NUTS_RG files
  // (made by scripts/simplify_nuts_shapes.js). A level is downloaded only when a region of it is selected.
  private readonly SHAPES_URL = 'assets/nuts_shapes/nuts_{l}.json';
  private shapeCache: { [level: number]: { [nutsId: string]: any } } = {};
  private shapeLoading: { [level: number]: boolean } = {};
  /** Fires when the shapes of the selected regions have finished loading (the map redraws them). */
  activeGeometryChange = new Subject<void>();

  lauCodes: any = lauLevel;

  nuts0GeometryHash = {};
  nuts1GeometryHash = {};
  nuts2GeometryHash = {};
  nuts3GeometryHash = {};

  lauNamesHash = {};

  pilotPoints: any = pilotPointsJSON;
  pilotPointsHash = {};

  constructor() {

    // Sort by latin name
    // this.nuts.sort((a, b) => a.NAME_ENGLISH > b.NAME_ENGLISH && 1 || (a.NAME_LATN > b.NAME_LATN && 1 || -1));

    /*     console.log('NUTS sorted: ');
        console.log(this.nuts); */

    this.nuts.forEach(n => {
      // console.log(n.NUTS_ID);
      if (n.NUTS_ID.length === 2) { // NUTS 0
        this.nuts0Labels.push({
          NUTS_ID: n.NUTS_ID, CNTR_CODE: n.CNTR_CODE,
          NAME_LATN: n.NAME_LATN, NUTS_NAME: n.NUTS_NAME, NAME_ENGLISH: n.NAME_ENGLISH
        })
      } else if (n.NUTS_ID.length === 3) { // NUTS 1
        this.nuts1Labels.push({
          NUTS_ID: n.NUTS_ID, CNTR_CODE: n.CNTR_CODE,
          NAME_LATN: n.NAME_LATN, NUTS_NAME: n.NUTS_NAME, NAME_ENGLISH: n.NAME_ENGLISH
        })
      } else if (n.NUTS_ID.length === 4) { // NUTS 2
        this.nuts2Labels.push({
          NUTS_ID: n.NUTS_ID, CNTR_CODE: n.CNTR_CODE,
          NAME_LATN: n.NAME_LATN, NUTS_NAME: n.NUTS_NAME, NAME_ENGLISH: n.NAME_ENGLISH
        })
      } else if (n.NUTS_ID.length > 4) { // NUTS 3
        this.nuts3Labels.push({
          NUTS_ID: n.NUTS_ID, CNTR_CODE: n.CNTR_CODE,
          NAME_LATN: n.NAME_LATN, NUTS_NAME: n.NUTS_NAME, NAME_ENGLISH: n.NAME_ENGLISH
        })
      }
    });

    // this.nuts0Labels.sort((a, b) => a.NAME_ENGLISH > b.NAME_ENGLISH && 1 || -1 );

    this.nuts1Labels.sort((a, b) => a.NAME_ENGLISH > b.NAME_ENGLISH && 1 || (a.NAME_LATN > b.NAME_LATN && 1 || -1));
    this.nuts2Labels.sort((a, b) => a.NAME_ENGLISH > b.NAME_ENGLISH && 1 || (a.NAME_LATN > b.NAME_LATN && 1 || -1));
    this.nuts3Labels.sort((a, b) => a.NAME_ENGLISH > b.NAME_ENGLISH && 1 || (a.NAME_LATN > b.NAME_LATN && 1 || -1));


    this.nutsFeatures.features.forEach(f => {
      if (f.properties.LEVL_CODE === 0) {
        this.nuts0GeometryHash[f.properties.NUTS_ID] = f;
      } else if (f.properties.LEVL_CODE === 1) {
        this.nuts1GeometryHash[f.properties.NUTS_ID] = f;
      } else if (f.properties.LEVL_CODE === 2) {
        this.nuts2GeometryHash[f.properties.NUTS_ID] = f;
      } else if (f.properties.LEVL_CODE === 3) {
        this.nuts3GeometryHash[f.properties.NUTS_ID] = f;
      }
    });

    this.lauCodes.forEach(f => {
      this.lauNamesHash[f.CNTR_LAU_CODE] = f.LAU_LABEL;
    });

    // Pilot sites: point for the map, and the name shown in the location text.
    this.pilotPoints.features.forEach(f => {
      const id = f.properties.NUTS_ID;
      this.pilotPointsHash[id] = f;
      this.lauNamesHash[id] = f.properties.NAME_LATN || f.properties.NUTS_NAME;
    });

  }

  /** Download the region shapes of one NUTS level (once), then redraw the selected regions. */
  private loadShapes(level: number): void {
    if (this.shapeCache[level] || this.shapeLoading[level]) { return; }
    this.shapeLoading[level] = true;
    fetch(this.SHAPES_URL.replace('{l}', String(level)))
      .then(res => res.json())
      .then(fc => {
        const byId = {};
        fc.features.forEach(f => { byId[f.properties.NUTS_ID] = f; });
        this.shapeCache[level] = byId;
        this.updateNUTSActive();
        this.activeGeometryChange.next();
      })
      .catch(() => { /* shading is optional: filtering works without it */ })
      .then(() => { this.shapeLoading[level] = false; });
  }

  getFeatureByNUTSID(nutsID): any { // Feature is a point
    if (this.pilotPointsHash[nutsID]) {
      return this.pilotPointsHash[nutsID];
    }
    let nuts = null;
    this.nutsFeatures.features.forEach(n => {
      if (n.properties.NUTS_ID === nutsID) {
        nuts = n;
      }
    });
    return nuts;
  }

  /**
   * Shapes of the regions chosen in the Administrative Level filter, for shading on the map.
   * A level whose shapes are not loaded yet is fetched; activeGeometryChange fires when it arrives.
   */
  updateNUTSActive() {
    const features = [];
    [this.nuts0Active, this.nuts1Active, this.nuts2Active, this.nuts3Active].forEach((active, level) => {
      if (!active || active.length === 0) { return; }
      const shapes = this.shapeCache[level];
      if (!shapes) { this.loadShapes(level); return; }
      active.forEach(n => {
        const g = shapes[n.NUTS_ID];
        if (g) { features.push(g); }
      });
    });
    this.nutsActiveGeometry = { 'type': 'FeatureCollection', 'features': features };
  }

  /** Number of solutions per NUTS code (any level), shown next to each choice in the filter. */
  solutionCounts: { [nutsId: string]: number } = {};

  /** Count, for every NUTS code, how many solutions have it in their location path. */
  countSolutions(cases: any[]): void {
    const counts = {};
    (cases || []).forEach(c => {
      const codes = new Set<string>();
      (c.geographic_extent || []).forEach(path => (path || []).forEach(code => codes.add(code)));
      codes.forEach(code => { counts[code] = (counts[code] || 0) + 1; });
    });
    this.solutionCounts = counts;
  }

  /** Text key of the current region selection (to notice when it changes). */
  activeRegionKey(): string {
    return [this.nuts0Active, this.nuts1Active, this.nuts2Active, this.nuts3Active]
      .map(a => (a || []).map(n => n.NUTS_ID).join(',')).join('|');
  }

}
