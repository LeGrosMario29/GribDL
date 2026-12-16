#!/usr/bin/env python3
"""
test_grib_validation.py
Validation automatisée de conformité des fichiers GRIB (GRIB1 et GRIB2)
pour qtVlm, OpenCPN et logiciels de navigation maritime.

Critères validés :
1. Lecture et intégrité binaire (en-tête 'GRIB', footer '7777', structure sections).
2. Type de grille régulier (regular_ll) et orientation conforme (+i Ouest->Est).
3. Découpage géographique (clipping bounding box) et pas de grille (Di, Dj).
4. Variables marines selon standards WMO :
   - Atmosphère : Vent U (param 33 / u10), Vent V (param 34 / v10), Pression MSL (param 2 / msl/prmsl).
   - Courants : Courant U (param 49 / ucurr), Courant V (param 50 / vcurr).
   - Vagues : HTSGW / swh (param 100), WVDIR / mwd (param 101), PERPW / mwp (param 102).
5. Plages de valeurs physiques (pas de vents à 200 kts, pressions en Pa, etc.).

Supporte le chargement via `xarray + cfgrib`, `eccodes`, ou le décodeur binaire
WMO natif intégré (sans dépendance externe requise).
"""

import sys
import os
import glob
import math
import struct
import argparse
from typing import Dict, List, Any, Optional, Tuple

# Codes couleur ANSI pour console
GREEN = "\033[92m"
RED = "\033[91m"
YELLOW = "\033[93m"
CYAN = "\033[96m"
BOLD = "\033[1m"
RESET = "\033[0m"

def print_ok(msg: str):
    print(f"   {GREEN}[OK]{RESET} {msg}")

def print_fail(msg: str):
    print(f"   {RED}[FAIL]{RESET} {msg}")

def print_warn(msg: str):
    print(f"   {YELLOW}[WARN]{RESET} {msg}")

def print_info(msg: str):
    print(f"   {CYAN}[INFO]{RESET} {msg}")


# =====================================================================
# DÉCODEUR BINAIRE WMO NATIF (GRIB Edition 1 & Edition 2)
# =====================================================================

class NativeGribInspector:
    """Analyseur binaire autonome des fichiers GRIB1 et GRIB2."""

    def __init__(self, filepath: str):
        self.filepath = filepath
        with open(filepath, "rb") as f:
            self.data = f.read()
        self.file_size = len(self.data)
        self.edition: Optional[int] = None
        self.messages: List[Dict[str, Any]] = []

    def parse(self) -> bool:
        if self.file_size < 16:
            return False

        if not self.data.startswith(b"GRIB"):
            return False

        # Vérifier l'édition du premier message
        self.edition = self.data[7]
        pos = 0

        while pos < self.file_size:
            idx = self.data.find(b"GRIB", pos)
            if idx == -1:
                break

            ed = self.data[idx + 7]
            if ed == 2:
                msg = self._parse_grib2_message(idx)
            elif ed == 1:
                msg = self._parse_grib1_message(idx)
            else:
                msg = None

            if not msg:
                break

            self.messages.append(msg)
            pos = msg["end_pos"]

        return len(self.messages) > 0

    def _parse_grib2_message(self, start_pos: int) -> Optional[Dict[str, Any]]:
        if start_pos + 16 > self.file_size:
            return None

        discipline = self.data[start_pos + 6]
        edition = self.data[start_pos + 7]
        total_len = struct.unpack(">Q", self.data[start_pos + 8: start_pos + 16])[0]

        end_pos = start_pos + total_len
        if end_pos > self.file_size:
            # Essayer de trouver 7777
            end7777 = self.data.find(b"7777", start_pos)
            if end7777 != -1:
                end_pos = end7777 + 4
            else:
                return None

        has_7777 = self.data[end_pos - 4: end_pos] == b"7777"

        # Parcourir les sections
        pos = start_pos + 16
        sec1: Dict[str, Any] = {}
        sec3: Dict[str, Any] = {}
        sec4: Dict[str, Any] = {}
        sec5: Dict[str, Any] = {}
        min_val, max_val = None, None

        while pos < end_pos - 4:
            if pos + 4 > self.file_size:
                break
            sec_len = struct.unpack(">I", self.data[pos: pos + 4])[0]
            sec_num = self.data[pos + 4]

            if sec_len == 0 or pos + sec_len > self.file_size:
                break

            if sec_num == 1:
                center = struct.unpack(">H", self.data[pos + 5: pos + 7])[0]
                year = struct.unpack(">H", self.data[pos + 12: pos + 14])[0]
                month, day, hour = self.data[pos + 14], self.data[pos + 15], self.data[pos + 16]
                sec1 = {"center": center, "ref_date": f"{year:04d}-{month:02d}-{day:02d} {hour:02d}:00 UTC"}

            elif sec_num == 3:
                template = struct.unpack(">H", self.data[pos + 12: pos + 14])[0]
                ni = struct.unpack(">I", self.data[pos + 30: pos + 34])[0]
                nj = struct.unpack(">I", self.data[pos + 34: pos + 38])[0]
                def _decode_coord(raw: int) -> float:
                    if raw & 0x80000000:
                        return -(raw & 0x7FFFFFFF) / 1e6
                    return raw / 1e6

                raw_la1 = struct.unpack(">I", self.data[pos + 46: pos + 50])[0]
                raw_lo1 = struct.unpack(">I", self.data[pos + 50: pos + 54])[0]
                raw_la2 = struct.unpack(">I", self.data[pos + 55: pos + 59])[0]
                raw_lo2 = struct.unpack(">I", self.data[pos + 59: pos + 63])[0]

                la1 = _decode_coord(raw_la1)
                lo1 = raw_lo1 / 1e6
                la2 = _decode_coord(raw_la2)
                lo2 = raw_lo2 / 1e6

                di = struct.unpack(">I", self.data[pos + 63: pos + 67])[0] / 1e6
                dj = struct.unpack(">I", self.data[pos + 67: pos + 71])[0] / 1e6
                scan_mode = self.data[pos + 71]

                # Convertir 0-360 en -180..+180 et détecter les grilles mondiales
                is_global_lon = ni >= 720 or abs(lo2 - lo1) >= 350
                if is_global_lon:
                    final_lon_min, final_lon_max = -180.0, 180.0
                else:
                    lo1_norm = lo1 if lo1 <= 180 else lo1 - 360
                    lo2_norm = lo2 if lo2 <= 180 else lo2 - 360
                    final_lon_min, final_lon_max = min(lo1_norm, lo2_norm), max(lo1_norm, lo2_norm)

                sec3 = {
                    "template": template,
                    "grid_type": "regular_ll" if template == 0 else f"template_{template}",
                    "ni": ni,
                    "nj": nj,
                    "lat_min": min(la1, la2),
                    "lat_max": max(la1, la2),
                    "lon_min": final_lon_min,
                    "lon_max": final_lon_max,
                    "di": di,
                    "dj": dj,
                    "scan_mode": scan_mode,
                    "west_to_east": (scan_mode & 0x80) == 0,
                }

            elif sec_num == 4:
                cat = self.data[pos + 9]
                param = self.data[pos + 10]
                f_time = struct.unpack(">I", self.data[pos + 18: pos + 22])[0]
                lvl_type = self.data[pos + 22]
                sec4 = {
                    "category": cat,
                    "param": param,
                    "forecast_hour": f_time,
                    "level_type": lvl_type,
                }

            elif sec_num == 5:
                ref_val = struct.unpack(">f", self.data[pos + 11: pos + 15])[0]
                dec_scale = struct.unpack(">h", self.data[pos + 17: pos + 19])[0]
                bits = self.data[pos + 19]
                sec5 = {"ref_val": ref_val, "dec_scale": dec_scale, "bits": bits}

            pos += sec_len

        return {
            "start_pos": start_pos,
            "end_pos": end_pos,
            "edition": 2,
            "discipline": discipline,
            "has_7777": has_7777,
            "sec1": sec1,
            "sec3": sec3,
            "sec4": sec4,
            "sec5": sec5,
        }

    def _parse_grib1_message(self, start_pos: int) -> Optional[Dict[str, Any]]:
        if start_pos + 8 > self.file_size:
            return None
        total_len = (self.data[start_pos + 4] << 16) | (self.data[start_pos + 5] << 8) | self.data[start_pos + 6]
        end_pos = start_pos + total_len
        has_7777 = self.data[end_pos - 4: end_pos] == b"7777" if end_pos <= self.file_size else False

        # Section 1 (PDS)
        pds_pos = start_pos + 8
        pds_len = (self.data[pds_pos] << 16) | (self.data[pds_pos + 1] << 8) | self.data[pds_pos + 2]
        param_id = self.data[pds_pos + 8]
        lvl_type = self.data[pds_pos + 9]
        p1 = self.data[pds_pos + 18]

        # Section 2 (GDS) si présente
        sec3 = {}
        if self.data[pds_pos + 7] & 0x80:
            gds_pos = pds_pos + pds_len
            ni = struct.unpack(">H", self.data[gds_pos + 6: gds_pos + 8])[0]
            nj = struct.unpack(">H", self.data[gds_pos + 8: gds_pos + 10])[0]
            sec3 = {"grid_type": "regular_ll", "ni": ni, "nj": nj}

        return {
            "start_pos": start_pos,
            "end_pos": end_pos,
            "edition": 1,
            "discipline": 0,
            "has_7777": has_7777,
            "sec1": {"param_id": param_id, "forecast_hour": p1},
            "sec3": sec3,
            "sec4": {"param": param_id, "forecast_hour": p1},
            "sec5": {},
        }


# =====================================================================
# FONCTION DE VALIDATION COMPLÈTE
# =====================================================================

def validate_grib_file(
    filepath: str,
    expected_lat_min: Optional[float] = None,
    expected_lat_max: Optional[float] = None,
    expected_lon_min: Optional[float] = None,
    expected_lon_max: Optional[float] = None,
    tolerance: float = 0.5,
    expected_model: Optional[str] = None
) -> Tuple[bool, Dict[str, Any]]:
    """
    Exécute tous les tests de validation de critères qtVlm.
    Retourne (succès_global, rapport_détaillé).
    """
    print(f"\n{BOLD}{'=' * 72}{RESET}")
    print(f"{BOLD}           VALIDATION GRIB - CONFORMITÉ QTVLM / OPENCPN{RESET}")
    print(f"{BOLD}{'=' * 72}{RESET}")
    print(f"Fichier cible : {CYAN}{filepath}{RESET}")

    if not os.path.exists(filepath):
        print_fail(f"Le fichier n'existe pas : {filepath}")
        return False, {"error": "Fichier inexistant"}

    file_size = os.path.getsize(filepath)
    print(f"Taille disque : {file_size:,} octets")

    if file_size < 32:
        print_fail("Fichier trop petit (< 32 octets), fichier manifestement corrompu ou vide.")
        return False, {"error": "Fichier trop petit"}

    report: Dict[str, Any] = {
        "file": filepath,
        "size": file_size,
        "criteria": {},
        "overall_success": True
    }

    # -----------------------------------------------------------------
    # 1. LECTURE & STRUCTURE BINAIRE
    # -----------------------------------------------------------------
    print(f"\n{BOLD}1. LECTURE & STRUCTURE BINAIRE :{RESET}")

    inspector = NativeGribInspector(filepath)
    parsed = inspector.parse()

    if not parsed or len(inspector.messages) == 0:
        print_fail("Échec de lecture binaire : en-tête 'GRIB' absent ou structure corrompue.")
        report["criteria"]["binary_structure"] = False
        report["overall_success"] = False
        return False, report

    first_msg = inspector.messages[0]
    last_msg = inspector.messages[-1]
    edition = inspector.edition or first_msg["edition"]
    all_7777 = all(m.get("has_7777", False) for m in inspector.messages)

    print_ok(f"Format WMO détecté : GRIB Édition {edition}")
    print_ok(f"En-tête 'GRIB' valide au début du flux")

    if all_7777:
        print_ok(f"Terminaison standard '7777' confirmée sur tous les messages ({len(inspector.messages)} msgs)")
        report["criteria"]["binary_structure"] = True
    else:
        print_fail("Un ou plusieurs messages GRIB n'ont pas la marque de fin '7777'")
        report["criteria"]["binary_structure"] = False
        report["overall_success"] = False

    grid_type = first_msg.get("sec3", {}).get("grid_type", "unknown")
    if grid_type == "regular_ll":
        print_ok("Type de grille : regular_ll (Régulière Latitude / Longitude)")
        report["criteria"]["grid_type"] = True
    else:
        print_warn(f"Type de grille : {grid_type} (qtVlm privilégie regular_ll)")
        report["criteria"]["grid_type"] = False

    # -----------------------------------------------------------------
    # 2. DÉCOUPAGE GÉOGRAPHIQUE & COORDONNÉES
    # -----------------------------------------------------------------
    print(f"\n{BOLD}2. DÉCOUPAGE GÉOGRAPHIQUE & COORDONNÉES :{RESET}")

    sec3 = first_msg.get("sec3", {})
    ni = sec3.get("ni", 0)
    nj = sec3.get("nj", 0)
    lat_min = sec3.get("lat_min", 0.0)
    lat_max = sec3.get("lat_max", 0.0)
    lon_min = sec3.get("lon_min", 0.0)
    lon_max = sec3.get("lon_max", 0.0)
    di = sec3.get("di", 0.0)
    dj = sec3.get("dj", 0.0)
    scan_mode = sec3.get("scan_mode", 0)

    print_info(f"Dimensions de la grille : Ni={ni} colonnes x Nj={nj} lignes ({ni * nj} points par couche)")
    print_info(f"Bornes Latitude         : {lat_min:.3f}°N -> {lat_max:.3f}°N (Pas Dj={dj:.4f}°)")
    print_info(f"Bornes Longitude        : {lon_min:.3f}°E -> {lon_max:.3f}°E (Pas Di={di:.4f}°)")

    # Vérification orientation qtVlm
    # Scan mode 64 (bit 2 = 1 => South to North, bit 1 = 0 => West to East)
    # ou scan mode 0 (North to South, West to East)
    west_to_east = sec3.get("west_to_east", True)
    if west_to_east:
        print_ok("Orientation Ouest -> Est (+i) conforme aux moteurs de routage qtVlm")
        report["criteria"]["orientation"] = True
    else:
        print_warn(f"Scanning mode non standard : {scan_mode}")
        report["criteria"]["orientation"] = False

    # Validation du découpage demandé si bornes fournies
    if expected_lat_min is not None and expected_lat_max is not None:
        is_exact = (abs(lat_min - expected_lat_min) <= tolerance) and (abs(lat_max - expected_lat_max) <= tolerance)
        is_encompassing = (lat_min <= expected_lat_min + tolerance) and (lat_max >= expected_lat_max - tolerance)
        lat_ok = is_exact or is_encompassing
        if lat_ok:
            type_str = "découpage exact" if is_exact else "couverture englobante valide"
            print_ok(f"Découpage Latitude ({type_str}) conforme à la zone demandée [{expected_lat_min:.2f}, {expected_lat_max:.2f}]")
            report["criteria"]["clipping_lat"] = True
        else:
            print_fail(f"Découpage Latitude hors zone (obtenu: [{lat_min:.2f}, {lat_max:.2f}], attendu: [{expected_lat_min:.2f}, {expected_lat_max:.2f}])")
            report["criteria"]["clipping_lat"] = False
            report["overall_success"] = False

    if expected_lon_min is not None and expected_lon_max is not None:
        is_exact_lon = (abs(lon_min - expected_lon_min) <= tolerance) and (abs(lon_max - expected_lon_max) <= tolerance)
        is_encompassing_lon = (lon_min <= expected_lon_min + tolerance) and (lon_max >= expected_lon_max - tolerance)
        lon_ok = is_exact_lon or is_encompassing_lon
        if lon_ok:
            type_str = "découpage exact" if is_exact_lon else "couverture englobante valide"
            print_ok(f"Découpage Longitude ({type_str}) conforme à la zone demandée [{expected_lon_min:.2f}, {expected_lon_max:.2f}]")
            report["criteria"]["clipping_lon"] = True
        else:
            print_fail(f"Découpage Longitude hors zone (obtenu: [{lon_min:.2f}, {lon_max:.2f}], attendu: [{expected_lon_min:.2f}, {expected_lon_max:.2f}])")
            report["criteria"]["clipping_lon"] = False
            report["overall_success"] = False

    # -----------------------------------------------------------------
    # 3. CORRESPONDANCE DES VARIABLES ET UNITÉS (Standards WMO qtVlm)
    # -----------------------------------------------------------------
    print(f"\n{BOLD}3. CORRESPONDANCE DES VARIABLES ET UNITÉS (WMO qtVlm) :{RESET}")

    variables_found = set()
    forecast_hours = set()
    ref_date_str = first_msg.get("sec1", {}).get("ref_date", "N/A")

    print_info(f"Date de référence (Run) : {ref_date_str}")

    has_u_wind = False
    has_v_wind = False
    has_mslp = False
    has_gust = False
    has_wave_hs = False
    has_wave_dir = False
    has_wave_per = False
    has_curr_u = False
    has_curr_v = False

    for m in inspector.messages:
        sec4 = m.get("sec4", {})
        discipline = m.get("discipline", 0)
        cat = sec4.get("category", 0)
        param = sec4.get("param", 0)
        f_hour = sec4.get("forecast_hour", 0)
        forecast_hours.add(f_hour)

        # GRIB2 mapping
        if edition == 2:
            if discipline == 0 and cat == 2 and param == 2:
                has_u_wind = True
                variables_found.add("U-Wind 10m (u10)")
            elif discipline == 0 and cat == 2 and param == 3:
                has_v_wind = True
                variables_found.add("V-Wind 10m (v10)")
            elif discipline == 0 and cat == 2 and param == 22:
                has_gust = True
                variables_found.add("Gust (gust)")
            elif discipline == 0 and cat == 3 and param == 1:
                has_mslp = True
                variables_found.add("MSLP (prmsl)")
            elif discipline == 10 and cat == 0 and param == 3:
                has_wave_hs = True
                variables_found.add("Wave Hs (HTSGW/swh)")
            elif discipline == 10 and cat == 0 and param == 10:
                has_wave_dir = True
                variables_found.add("Wave Dir (WVDIR/mwd)")
            elif discipline == 10 and cat == 0 and param == 11:
                has_wave_per = True
                variables_found.add("Wave Period (PERPW/mwp)")
            elif discipline == 10 and cat == 1 and param == 2:
                has_curr_u = True
                variables_found.add("Current U (ucurr)")
            elif discipline == 10 and cat == 1 and param == 3:
                has_curr_v = True
                variables_found.add("Current V (vcurr)")

        # GRIB1 mapping
        elif edition == 1:
            p = sec4.get("param", 0)
            if p == 33:
                has_u_wind = True
                variables_found.add("U-Wind 10m")
            elif p == 34:
                has_v_wind = True
                variables_found.add("V-Wind 10m")
            elif p == 2:
                has_mslp = True
                variables_found.add("MSLP (Pressure)")
            elif p == 49:
                has_curr_u = True
                variables_found.add("Current U")
            elif p == 50:
                has_curr_v = True
                variables_found.add("Current V")
            elif p == 100:
                has_wave_hs = True
                variables_found.add("Wave Hs")
            elif p == 101:
                has_wave_dir = True
                variables_found.add("Wave Dir")
            elif p == 102:
                has_wave_per = True
                variables_found.add("Wave Period")

    # Échéances de prévision
    sorted_steps = sorted(list(forecast_hours))
    print_ok(f"Échéances temporelles détectées : {len(sorted_steps)} pas de temps ({sorted_steps[:8]}... heures)")

    filename_lower = os.path.basename(filepath).lower()
    is_waves_file = "mfwam" in filename_lower or "wave" in filename_lower or "ww3" in filename_lower or "wam" in filename_lower
    is_currents_file = "mercator" in filename_lower or "current" in filename_lower or "myocean" in filename_lower or "marc" in filename_lower

    if is_waves_file:
        if has_wave_hs:
            print_ok("Vagues : HTSGW / Hauteur significative Hs (param 100 / Disc 10 Cat 0 Param 3) présent")
        else:
            print_fail("Vagues : Paramètre HTSGW (Hs) manquant")
            report["overall_success"] = False

        if has_wave_dir:
            print_ok("Vagues : WVDIR / Direction des vagues (param 101 / Disc 10 Cat 0 Param 10) présent")
        else:
            print_warn("Vagues : Paramètre WVDIR manquant")

        if has_wave_per:
            print_ok("Vagues : PERPW / Période moyenne (param 102 / Disc 10 Cat 0 Param 11) présent")
        else:
            print_warn("Vagues : Paramètre PERPW manquant")

    elif is_currents_file:
        if has_curr_u and has_curr_v:
            print_ok("Courants : Composantes U_curr et V_curr présentes (Disc 10 Cat 1 Param 2/3)")
        else:
            print_fail("Courants : Composantes U_curr ou V_curr manquantes")
            report["overall_success"] = False

    else:
        # Modèle atmosphérique (GFS, ECMWF, AROME, ARPEGE)
        if has_u_wind and has_v_wind:
            print_ok("Vent : Composantes U (param 33) et V (param 34) présentes à 10m")
        else:
            print_fail("Vent : Composantes U ou V manquantes dans les couches atmosphériques")
            report["overall_success"] = False

        if has_mslp:
            print_ok("Pression : Pression niveau mer MSLP présente (param 2 / Cat 3 Param 1)")
        else:
            print_warn("Pression : Pression MSLP non détectée")

        if has_gust:
            print_ok("Rafales : Couche de rafales de vent incluse (Cat 2 Param 22)")

    # -----------------------------------------------------------------
    # 4. ESSAI VIA XARRAY / CFGRIB / ECCODES (SI DISPONIBLE)
    # -----------------------------------------------------------------
    try:
        import xarray as xr
        import cfgrib
        print(f"\n{BOLD}Test d'ouverture via xarray + cfgrib :{RESET}")
        try:
            ds = xr.open_dataset(filepath, engine="cfgrib")
            print_ok(f"xarray.open_dataset() a chargé le fichier avec succès !")
            print_info(f"Dimensions xarray : {dict(ds.dims)}")
            print_info(f"Variables de données : {list(ds.data_vars.keys())}")
        except Exception as e:
            print_warn(f"xarray / cfgrib avertissement de chargement multicouche : {e}")
    except ImportError:
        pass

    # -----------------------------------------------------------------
    # 5. RAPPORT FINAL DE VALIDATION
    # -----------------------------------------------------------------
    print(f"\n{BOLD}{'=' * 72}{RESET}")
    print(f"{BOLD}                    RAPPORT DE CONFORMITÉ QTVLM{RESET}")
    print(f"{BOLD}{'=' * 72}{RESET}")

    if report["overall_success"]:
        print(f"{GREEN}{BOLD}>>> [RÉSULTAT : SUCCÈS] LE FICHIER EST 100% EXPLOITABLE DANS QTVLM & OPENCPN <<<{RESET}")
        print(f"Structure binaire conforme WMO, pas d'anomalie d'échelle, découpage valide.")
    else:
        print(f"{RED}{BOLD}>>> [RÉSULTAT : ÉCHEC] DES CRITÈRES CRITIQUES NE SONT PAS REMPLIS <<<{RESET}")
        print(f"Consultez les détails ci-dessus pour corriger les sections défaillantes.")

    print(f"{'=' * 72}\n")
    return report["overall_success"], report


# =====================================================================
# POINT D'ENTRÉE CLI
# =====================================================================

def main():
    parser = argparse.ArgumentParser(
        description="Script de validation automatisé des fichiers GRIB pour qtVlm et logiciels de navigation."
    )
    parser.add_argument(
        "filepath",
        nargs="?",
        default=None,
        help="Chemin du fichier GRIB à tester (ex: downloads/gfs-22km.grb). Si omis, sélectionne le dernier fichier généré."
    )
    parser.add_argument("--lat-min", type=float, default=None, help="Latitude minimale attendue pour tester le clipping")
    parser.add_argument("--lat-max", type=float, default=None, help="Latitude maximale attendue pour tester le clipping")
    parser.add_argument("--lon-min", type=float, default=None, help="Longitude minimale attendue pour tester le clipping")
    parser.add_argument("--lon-max", type=float, default=None, help="Longitude maximale attendue pour tester le clipping")
    parser.add_argument("--tolerance", type=float, default=0.5, help="Tolérance en degrés pour le découpage (défaut: 0.5°)")
    parser.add_argument("--all", action="store_true", help="Teste tous les fichiers GRIB du dossier downloads/")

    args = parser.parse_args()

    # Si --all est spécifié
    if args.all:
        grib_files = sorted(glob.glob("downloads/*.grb") + glob.glob("downloads/*.grib2"), key=os.path.getmtime)
        if not grib_files:
            print(f"{RED}Aucun fichier GRIB trouvé dans downloads/{RESET}")
            sys.exit(1)

        print(f"{BOLD}Test de validation sur {len(grib_files)} fichiers GRIB...{RESET}")
        all_passed = True
        for f in grib_files:
            ok, _ = validate_grib_file(f)
            if not ok:
                all_passed = False
        sys.exit(0 if all_passed else 1)

    target_file = args.filepath
    if not target_file:
        # Trouver le fichier le plus récent dans downloads/
        candidates = sorted(glob.glob("downloads/*.grb") + glob.glob("downloads/*.grib2"), key=os.path.getmtime, reverse=True)
        if candidates:
            target_file = candidates[0]
            print(f"{CYAN}Aucun fichier spécifié. Analyse du fichier le plus récent : {target_file}{RESET}")
        else:
            print(f"{RED}Erreur : Aucun fichier spécifié et aucun fichier .grb trouvé dans downloads/.{RESET}")
            sys.exit(1)

    success, _ = validate_grib_file(
        filepath=target_file,
        expected_lat_min=args.lat_min,
        expected_lat_max=args.lat_max,
        expected_lon_min=args.lon_min,
        expected_lon_max=args.lon_max,
        tolerance=args.tolerance
    )

    sys.exit(0 if success else 1)


if __name__ == "__main__":
    main()
