#!/usr/bin/env python3
"""
Konwerter shop_list.xlsx (arkusz SELL) -> shop_list_data.js + automatyczny push na GitHuba.
Czyta plik .xlsx bezpośrednio w trybie tylko do odczytu (bez tworzenia kopii tymczasowych).
"""

from __future__ import annotations

import argparse
import datetime
import json
import os
import re
import subprocess
import sys
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

DEFAULT_XLSX_PATH = Path(
    r"D:\OneDrive\PRYWATNE\_GRY\_mroczne zakamarki\_Haluszki\_sklepik pliki\shop_list.xlsx"
)
TARGET_SHEET_NAME = "SELL"
OUTPUT_JS_NAME = "shop_list_data.js"

MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"

REQUIRED_COLUMNS = {
    "DINEK",
    "CENA",
    "typ",
    "LVL",
    "HP",
    "STAM",
    "WH",
    "DMG",
    "OX",
    "FOOD",
}

STAT_COLUMNS_FOR_LVL = [
    "HP",
    "mut HP",
    "STAM",
    "mut STAM",
    "WH",
    "mut WH",
    "DMG",
    "mut DMG",
    "OX",
    "mut OX",
    "FOOD",
    "mut FOOD",
]

NUMERIC_COLUMNS = {"CENA", "LVL", *STAT_COLUMNS_FOR_LVL}
EXCEL_ERRORS = {"#REF!", "#DIV/0!", "#VALUE!", "#NAME?", "#N/A", "#NUM!", "#NULL!"}


def col_letters_to_index(ref: str) -> int:
    """Zamienia referencję komórki (np. 'AB12') na indeks kolumny (0-based)."""
    match = re.match(r"^([A-Za-z]+)", ref)
    if not match:
        return -1
    letters = match.group(1).upper()
    idx = 0
    for ch in letters:
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return idx - 1


def clean_number_str(raw: str, col_name: str, row_num: int) -> str:
    """Czyści zapis liczbowy z Excela (spacje, twarde spacje, końcówki .0)."""
    val = raw.replace("\xa0", "").replace(" ", "").replace(",", ".").strip()
    if val == "":
        return ""
    if val in EXCEL_ERRORS:
        raise ValueError(f"Wiersz {row_num}, kolumna '{col_name}': błąd formuły Excela ({val}).")
    try:
        num = float(val)
    except ValueError as exc:
        raise ValueError(
            f"Wiersz {row_num}, kolumna '{col_name}': oczekiwano liczby, otrzymano {raw!r}."
        ) from exc
    if num.is_integer():
        return str(int(num))
    return str(num)


def load_shared_strings(zf: zipfile.ZipFile) -> list[str]:
    """Wczytuje tablicę współdzielonych tekstów z xl/sharedStrings.xml."""
    if "xl/sharedStrings.xml" not in zf.namelist():
        return []
    root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
    ns = {"m": MAIN_NS}
    strings: list[str] = []
    for si in root.findall("m:si", ns):
        parts = [t.text or "" for t in si.findall(".//m:t", ns)]
        strings.append("".join(parts))
    return strings


def resolve_sheet_path(zf: zipfile.ZipFile, target_name: str) -> str:
    """Znajduje ścieżkę XML dla wskazanego arkusza po nazwie (domyślnie 'SELL')."""
    wb_root = ET.fromstring(zf.read("xl/workbook.xml"))
    rels_root = ET.fromstring(zf.read("xl/_rels/workbook.xml.rels"))

    rel_map: dict[str, str] = {}
    for rel in rels_root.findall(f"{{{PKG_REL_NS}}}Relationship"):
        rid = rel.attrib.get("Id", "")
        target = rel.attrib.get("Target", "").lstrip("/")
        if not target.startswith("xl/"):
            target = f"xl/{target}"
        rel_map[rid] = target

    sheets = wb_root.findall(f".//{{{MAIN_NS}}}sheet")
    available_names = [s.attrib.get("name", "") for s in sheets]

    chosen_sheet = None
    for s in sheets:
        if s.attrib.get("name", "").strip() == target_name:
            chosen_sheet = s
            break

    if chosen_sheet is None:
        if len(sheets) == 1:
            chosen_sheet = sheets[0]
            print(
                f"Uwaga: nie znaleziono arkusza '{target_name}', używam jedynego dostępnego: '{available_names[0]}'."
            )
        else:
            raise ValueError(
                f"Nie znaleziono arkusza '{target_name}'. Dostępne arkusze: {available_names}"
            )

    rid = chosen_sheet.attrib.get(f"{{{REL_NS}}}id", "")
    sheet_path = rel_map.get(rid)
    if not sheet_path or sheet_path not in zf.namelist():
        raise ValueError(f"Nie udało się odnaleźć pliku XML dla arkusza '{target_name}'.")
    return sheet_path


def extract_cell_value(cell: ET.Element, shared_strings: list[str], row_num: int) -> str:
    """Wyciąga wartość tekstową/liczbową komórki z XML arkusza."""
    ns = {"m": MAIN_NS}
    cell_type = cell.attrib.get("t", "")
    v_el = cell.find("m:v", ns)
    raw = v_el.text if (v_el is not None and v_el.text is not None) else ""

    if cell_type == "s":
        if raw == "":
            return ""
        idx = int(raw)
        return shared_strings[idx] if 0 <= idx < len(shared_strings) else ""
    if cell_type == "inlineStr":
        is_el = cell.find("m:is", ns)
        if is_el is None:
            return ""
        return "".join(t.text or "" for t in is_el.findall(".//m:t", ns))
    if cell_type == "b":
        return "TRUE" if raw == "1" else "FALSE"
    if cell_type == "e":
        raise ValueError(f"Wiersz {row_num}, komórka {cell.attrib.get('r')}: błąd Excela ({raw}).")
    return raw


def parse_xlsx_to_rows(xlsx_path: Path, sheet_name: str = TARGET_SHEET_NAME) -> list[dict[str, str]]:
    """Parsuje arkusz z pliku .xlsx bez tworzenia kopii tymczasowych."""
    if not xlsx_path.exists():
        raise FileNotFoundError(f"Nie znaleziono pliku: {xlsx_path}")

    try:
        zf = zipfile.ZipFile(xlsx_path, "r")
    except PermissionError as exc:
        raise PermissionError(
            f"Brak dostępu do pliku '{xlsx_path}'. Zamknij Excela lub poczekaj na synchronizację OneDrive."
        ) from exc

    with zf:
        shared_strings = load_shared_strings(zf)
        sheet_path = resolve_sheet_path(zf, sheet_name)
        ws_root = ET.fromstring(zf.read(sheet_path))

    ns = {"m": MAIN_NS}
    xml_rows = ws_root.findall(".//m:sheetData/m:row", ns)
    if not xml_rows:
        raise ValueError(f"Arkusz '{sheet_name}' jest pusty.")

    # Wiersz nagłówkowy (pierwszy niepusty wiersz)
    headers: dict[int, str] = {}
    header_row_idx = -1
    for idx, row_el in enumerate(xml_rows):
        row_num = int(row_el.attrib.get("r", idx + 1))
        temp_headers: dict[int, str] = {}
        for cell in row_el.findall("m:c", ns):
            col_idx = col_letters_to_index(cell.attrib.get("r", ""))
            if col_idx < 0:
                continue
            val = extract_cell_value(cell, shared_strings, row_num).strip()
            if val:
                temp_headers[col_idx] = val
        if temp_headers:
            headers = temp_headers
            header_row_idx = idx
            break

    if not headers:
        raise ValueError(f"Nie znaleziono nagłówków w arkuszu '{sheet_name}'.")

    missing = REQUIRED_COLUMNS - set(headers.values())
    if missing:
        raise ValueError(
            f"Brak wymaganych kolumn w arkuszu '{sheet_name}': {sorted(missing)}"
        )

    parsed_rows: list[dict[str, str]] = []
    for idx in range(header_row_idx + 1, len(xml_rows)):
        row_el = xml_rows[idx]
        row_num = int(row_el.attrib.get("r", idx + 1))
        row_obj: dict[str, str] = {col_name: "" for col_name in headers.values()}

        for cell in row_el.findall("m:c", ns):
            col_idx = col_letters_to_index(cell.attrib.get("r", ""))
            col_name = headers.get(col_idx)
            if not col_name:
                continue
            val = extract_cell_value(cell, shared_strings, row_num).strip()
            if val in EXCEL_ERRORS:
                raise ValueError(
                    f"Wiersz {row_num}, kolumna '{col_name}': błąd formuły Excela ({val})."
                )
            if col_name in NUMERIC_COLUMNS:
                val = clean_number_str(val, col_name, row_num)
            row_obj[col_name] = val

        # Pomijamy puste wiersze (bez nazwy stworzenia)
        if not row_obj.get("DINEK", "").strip():
            continue

        # Fallback: jeśli Excel nie zapisał wyliczonej wartości formuły LVL, policz ją lokalnie
        if row_obj.get("LVL", "") == "":
            stat_sum = 0
            for stat_col in STAT_COLUMNS_FOR_LVL:
                sval = row_obj.get(stat_col, "")
                if sval:
                    stat_sum += int(float(sval))
            row_obj["LVL"] = str(stat_sum + 1)

        parsed_rows.append(row_obj)

    if not parsed_rows:
        raise ValueError(f"Brak poprawnych wierszy z danymi w arkuszu '{sheet_name}'.")

    return parsed_rows


def write_js_file(rows: list[dict[str, str]], output_path: Path) -> None:
    """Zapisuje dane jako poprawny plik JavaScript."""
    payload = json.dumps(rows, ensure_ascii=False, indent=2)
    content = (
        "// Plik wygenerowany automatycznie przez update_shop.py z shop_list.xlsx\n"
        f"// Liczba pozycji: {len(rows)}\n"
        f"const SHOP_LIST_DATA = {payload};\n"
    )
    output_path.write_text(content, encoding="utf-8")


def run_git(args: list[str], repo_dir: Path) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["git", *args],
        cwd=repo_dir,
        text=True,
        capture_output=True,
        encoding="utf-8",
        errors="replace",
    )


def git_commit_and_push(repo_dir: Path, files_to_commit: list[str]) -> None:
    """Wysyła zmiany na GitHuba tylko jeśli plik faktycznie się zmienił."""
    status = run_git(["status", "--porcelain", *files_to_commit], repo_dir)
    if status.returncode != 0:
        raise RuntimeError(f"Błąd 'git status': {status.stderr.strip()}")

    if not status.stdout.strip():
        print("Brak zmian w danych sklepu — pomijam commit i push.")
        return

    add_res = run_git(["add", *files_to_commit], repo_dir)
    if add_res.returncode != 0:
        raise RuntimeError(f"Błąd 'git add': {add_res.stderr.strip()}")

    timestamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    commit_msg = f"Aktualizacja oferty sklepu ({timestamp})"
    commit_res = run_git(["commit", "-m", commit_msg], repo_dir)
    if commit_res.returncode != 0:
        raise RuntimeError(f"Błąd 'git commit': {commit_res.stderr.strip()}")

    push_res = run_git(["push"], repo_dir)
    if push_res.returncode != 0:
        raise RuntimeError(
            "Błąd 'git push' (sprawdź internet, logowanie lub czy zdalna gałąź nie ma nowszych zmian):\n"
            + push_res.stderr.strip()
        )
    print(f"Wysłano na GitHuba: {commit_msg}")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Konwertuje shop_list.xlsx (arkusz SELL) do shop_list_data.js i wysyła na GitHuba."
    )
    parser.add_argument(
        "xlsx_path",
        nargs="?",
        default=str(DEFAULT_XLSX_PATH),
        help="Ścieżka do pliku .xlsx (domyślnie skonfigurowany plik w OneDrive).",
    )
    parser.add_argument(
        "--sheet",
        default=TARGET_SHEET_NAME,
        help=f"Nazwa arkusza do odczytu (domyślnie {TARGET_SHEET_NAME}).",
    )
    parser.add_argument(
        "--no-push",
        action="store_true",
        help="Tylko wygeneruj shop_list_data.js bez wysyłania na GitHuba.",
    )
    args = parser.parse_args()

    repo_dir = Path(__file__).resolve().parent
    xlsx_path = Path(args.xlsx_path)
    output_path = repo_dir / OUTPUT_JS_NAME

    try:
        rows = parse_xlsx_to_rows(xlsx_path, args.sheet)
        write_js_file(rows, output_path)
        print(f"Wygenerowano {output_path.name} ({len(rows)} pozycji z arkusza '{args.sheet}').")

        if not args.no_push:
            git_commit_and_push(repo_dir, [OUTPUT_JS_NAME])
    except Exception as exc:
        print(f"BŁĄD: {exc}", file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
