"""Impresión vía controlador GDI de Windows (tickets térmicos simulados en hoja, QR y códigos).

Usa `System.Drawing.Printing.PrintDocument` en PowerShell sin dependencias externas para
imprimir directamente en impresoras instaladas en Windows (p. ej. Canon G4010 series).
"""

import json
import subprocess
import sys

from . import escpos, tspl

_MM_POR_PULGADA = 25.4

# ---- Codificación EAN-13 (95 módulos) ----

_PARIDAD_EAN13 = (
    "LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG",
    "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL",
)
_TABLA_L = (
    "0001101", "0011001", "0010011", "0111101", "0100011",
    "0110001", "0101111", "0111011", "0110111", "0001011",
)
_TABLA_G = tuple(pat[::-1].translate(str.maketrans("01", "10")) for pat in _TABLA_L)
_TABLA_R = tuple(pat.translate(str.maketrans("01", "10")) for pat in _TABLA_L)


def patron_ean13(codigo: str) -> str:
    """Devuelve la cadena de 95 bits ('0'/'1') de un EAN-13 de 13 dígitos."""
    limpio = codigo.strip()
    if len(limpio) != 13 or not limpio.isdigit():
        raise ValueError("El código EAN-13 debe tener exactamente 13 dígitos.")
    paridad = _PARIDAD_EAN13[int(limpio[0])]
    izquierda = "".join(
        (_TABLA_L if tipo == "L" else _TABLA_G)[int(d)]
        for tipo, d in zip(paridad, limpio[1:7], strict=True)
    )
    derecha = "".join(_TABLA_R[int(d)] for d in limpio[7:])
    return f"101{izquierda}01010{derecha}101"


# ---- Codificación QR (ISO/IEC 18004, modo Byte, ECC M, versiones 1-3) ----

_GF_EXP = [1] * 512
_GF_LOG = [0] * 256
_x = 1
for _i in range(1, 255):
    _x = (_x << 1) ^ (0x11D if _x & 0x80 else 0)
    _GF_EXP[_i] = _x
    _GF_LOG[_x] = _i
for _i in range(255, 512):
    _GF_EXP[_i] = _GF_EXP[_i - 255]

_QR_VERSIONES_M = (
    (1, 21, 16, 10, ()),
    (2, 25, 28, 16, (18,)),
    (3, 29, 44, 26, (22,)),
)


def _gf_mul(a: int, b: int) -> int:
    if a == 0 or b == 0:
        return 0
    return _GF_EXP[_GF_LOG[a] + _GF_LOG[b]]


def _rs_ecc(datos: list[int], num_ecc: int) -> list[int]:
    gen = [1]
    for i in range(num_ecc):
        nuevo = [0] * (len(gen) + 1)
        raiz = _GF_EXP[i]
        for j, coef in enumerate(gen):
            nuevo[j] ^= coef
            nuevo[j + 1] ^= _gf_mul(coef, raiz)
        gen = nuevo
    res = list(datos) + [0] * num_ecc
    for i in range(len(datos)):
        factor = res[i]
        if factor:
            for j in range(1, len(gen)):
                res[i + j] ^= _gf_mul(gen[j], factor)
    return res[len(datos) :]


def _bits_formato(mascara: int) -> int:
    # ECC M = 0b00; BCH(15,5) con 0x537 y máscara 0x5412
    dato = (0 << 3) | mascara
    rem = dato << 10
    for shift in range(4, -1, -1):
        if rem & (1 << (shift + 10)):
            rem ^= 0x537 << shift
    return ((dato << 10) | rem) ^ 0x5412


def _colocar_cuadro(matriz: list[list[bool]], fijas: list[list[bool]], r0: int, c0: int) -> None:
    tam = len(matriz)
    for dr in range(-1, 8):
        for dc in range(-1, 8):
            r, c = r0 + dr, c0 + dc
            if not (0 <= r < tam and 0 <= c < tam):
                continue
            fijas[r][c] = True
            en_borde = dr in (0, 6) and 0 <= dc <= 6 or dc in (0, 6) and 0 <= dr <= 6
            en_centro = 2 <= dr <= 4 and 2 <= dc <= 4
            matriz[r][c] = en_borde or en_centro


def _colocar_alineamiento(matriz: list[list[bool]], fijas: list[list[bool]], rc: int, cc: int) -> None:
    for dr in range(-2, 3):
        for dc in range(-2, 3):
            r, c = rc + dr, cc + dc
            fijas[r][c] = True
            matriz[r][c] = max(abs(dr), abs(dc)) in (0, 2)


def codificar_qr(texto: str) -> list[list[bool]]:
    """Genera la matriz booleana del QR (ECC M, versión 1-3) para un código de stand."""
    crudo = texto.encode("utf-8")
    elegida = next((v for v in _QR_VERSIONES_M if len(crudo) + 2 <= v[2]), None)
    if elegida is None:
        raise ValueError("Texto demasiado largo para etiqueta QR de stand.")
    _, tam, data_cw, ec_cw, alineamientos = elegida

    bits = f"0100{len(crudo):08b}" + "".join(f"{b:08b}" for b in crudo)
    bits += "0" * min(4, data_cw * 8 - len(bits))
    while len(bits) % 8:
        bits += "0"
    datos = [int(bits[i : i + 8], 2) for i in range(0, len(bits), 8)]
    relleno = (0xEC, 0x11)
    while len(datos) < data_cw:
        datos.append(relleno[(len(datos) - len(bits) // 8) % 2])
    flujo = "".join(f"{b:08b}" for b in datos + _rs_ecc(datos, ec_cw))

    matriz = [[False] * tam for _ in range(tam)]
    fijas = [[False] * tam for _ in range(tam)]
    _colocar_cuadro(matriz, fijas, 0, 0)
    _colocar_cuadro(matriz, fijas, 0, tam - 7)
    _colocar_cuadro(matriz, fijas, tam - 7, 0)
    for centro in alineamientos:
        _colocar_alineamiento(matriz, fijas, centro, centro)
    for i in range(8, tam - 8):
        fijas[6][i] = fijas[i][6] = True
        matriz[6][i] = matriz[i][6] = i % 2 == 0
    fijas[tam - 8][8] = True
    matriz[tam - 8][8] = True
    for i in range(9):
        if i != 6:
            fijas[8][i] = fijas[i][8] = True
    for i in range(8):
        fijas[8][tam - 1 - i] = True
        if i < 7:
            fijas[tam - 1 - i][8] = True

    idx = 0
    subiendo = True
    col = tam - 1
    while col > 0:
        if col == 6:
            col -= 1
        filas = range(tam - 1, -1, -1) if subiendo else range(tam)
        for r in filas:
            for dc in (0, -1):
                c = col + dc
                if not fijas[r][c]:
                    bit = idx < len(flujo) and flujo[idx] == "1"
                    matriz[r][c] = bit ^ ((r + c) % 2 == 0)  # máscara 0
                    idx += 1
        subiendo = not subiendo
        col -= 2

    fmt = _bits_formato(0)
    coords_1 = (
        [(8, 0), (8, 1), (8, 2), (8, 3), (8, 4), (8, 5), (8, 7), (8, 8), (7, 8)]
        + [(5 - i, 8) for i in range(6)]
    )
    coords_2 = [(tam - 1 - i, 8) for i in range(7)] + [(8, tam - 8 + i) for i in range(8)]
    for pos, ((r1, c1), (r2, c2)) in enumerate(zip(coords_1, coords_2, strict=True)):
        bit = bool((fmt >> (14 - pos)) & 1)
        matriz[r1][c1] = bit
        matriz[r2][c2] = bit
    return matriz


# ---- Ejecución en Windows vía PowerShell + System.Drawing ----

_PS_IMPRIMIR = r"""
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Drawing
$raw = [Console]::In.ReadToEnd()
$cfg = ConvertFrom-Json $raw
$mmToUnit = 100.0 / 25.4
$doc = New-Object System.Drawing.Printing.PrintDocument
if ($cfg.impresora) { $doc.PrinterSettings.PrinterName = [string]$cfg.impresora }
if (-not $doc.PrinterSettings.IsValid) {
    throw "Impresora no válida o no encontrada: $($cfg.impresora)"
}
$a4 = $doc.PrinterSettings.PaperSizes | Where-Object {
    $_.Kind -eq 'A4' -or $_.PaperName -match '\bA4\b'
} | Select-Object -First 1
if (-not $a4) {
    $a4 = New-Object System.Drawing.Printing.PaperSize('A4', 827, 1169)
}
$doc.DefaultPageSettings.PaperSize = $a4
$doc.DocumentName = [string]$cfg.titulo_trabajo

$dibujarTicket = {
    param($g, $t, $ox, $oy)
    $w = [float]($t.ancho_mm * $mmToUnit)
    $cols = [int]$t.columnas
    $padX = [float](3.0 * $mmToUnit)
    $maxW = [float]($w - 2 * $padX)
    $sfL = New-Object System.Drawing.StringFormat([System.Drawing.StringFormat]::GenericTypographic)
    $sfL.Alignment = [System.Drawing.StringAlignment]::Near
    $sfL.FormatFlags = [System.Drawing.StringFormatFlags]::NoWrap
    $sfC = New-Object System.Drawing.StringFormat([System.Drawing.StringFormat]::GenericTypographic)
    $sfC.Alignment = [System.Drawing.StringAlignment]::Center
    $sfC.FormatFlags = [System.Drawing.StringFormatFlags]::NoWrap
    $fontPt = 8.0
    while ($fontPt -gt 4.8) {
        $fTest = New-Object System.Drawing.Font('Consolas', $fontPt, [System.Drawing.FontStyle]::Regular)
        $med = $g.MeasureString(('W' * $cols), $fTest, 10000, $sfL).Width
        $fTest.Dispose()
        if ($med -le ($maxW * 0.96)) { break }
        $fontPt -= 0.25
    }
    $fNorm = New-Object System.Drawing.Font('Consolas', $fontPt, [System.Drawing.FontStyle]::Regular)
    $fBold = New-Object System.Drawing.Font('Consolas', $fontPt, [System.Drawing.FontStyle]::Bold)
    $fTit = New-Object System.Drawing.Font('Consolas', ($fontPt + 1.8), [System.Drawing.FontStyle]::Bold)
    $penDash = New-Object System.Drawing.Pen([System.Drawing.Color]::Gray, 0.8)
    $penDash.DashStyle = [System.Drawing.Drawing2D.DashStyle]::Dash
    $y = [float]($oy + 4.0 * $mmToUnit)
    foreach ($r in $t.renglones) {
        $f = $fNorm
        $sf = $sfL
        if ($r.estilo -eq 'titulo') { $f = $fTit; $sf = $sfC }
        elseif ($r.estilo -eq 'centro') { $sf = $sfC }
        elseif ($r.estilo -eq 'negrita') { $f = $fBold }
        $rect = New-Object System.Drawing.RectangleF(($ox + $padX), $y, $maxW, 40.0)
        $txt = if ([string]::IsNullOrEmpty($r.texto)) { ' ' } else { [string]$r.texto }
        $g.DrawString($txt, $f, [System.Drawing.Brushes]::Black, $rect, $sf)
        $h = $f.GetHeight($g) * 1.15
        $y += [float]$h
    }
    $totalH = [float]($y - $oy + 4.0 * $mmToUnit)
    $g.DrawRectangle($penDash, [float]$ox, [float]$oy, $w, $totalH)
    $labelFont = New-Object System.Drawing.Font('Arial', 7.5, [System.Drawing.FontStyle]::Italic)
    $g.DrawString(
        "Rollo real: $($t.ancho_mm) mm ($cols cols)",
        $labelFont, [System.Drawing.Brushes]::DimGray, [float]$ox, [float]($oy - 4.0 * $mmToUnit)
    )
    $fNorm.Dispose(); $fBold.Dispose(); $fTit.Dispose(); $penDash.Dispose(); $labelFont.Dispose()
}

$dibujarEtiquetaQR = {
    param($g, $et, $ox, $oy, $wmm, $hmm)
    $w = [float]($wmm * $mmToUnit)
    $h = [float]($hmm * $mmToUnit)
    $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::DimGray, 0.7)
    $pen.DashStyle = [System.Drawing.Drawing2D.DashStyle]::Dash
    $g.DrawRectangle($pen, [float]$ox, [float]$oy, $w, $h)
    $mat = $et.matriz
    $n = $mat.Count
    $qrSide = [float](($hmm - 6.0) * $mmToUnit)
    $cell = $qrSide / $n
    $qx = [float]($ox + 3.0 * $mmToUnit)
    $qy = [float]($oy + 3.0 * $mmToUnit)
    for ($r = 0; $r -lt $n; $r++) {
        $fila = $mat[$r]
        for ($c = 0; $c -lt $n; $c++) {
            if ($fila[$c]) {
                $cw = [float]($cell + 0.15)
                $g.FillRectangle(
                    [System.Drawing.Brushes]::Black,
                    [float]($qx + $c * $cell), [float]($qy + $r * $cell), $cw, $cw
                )
            }
        }
    }
    $tx = [float]($qx + $qrSide + 3.0 * $mmToUnit)
    $tw = [float]($ox + $w - $tx - 2.0 * $mmToUnit)
    $fC = New-Object System.Drawing.Font('Arial', 10.5, [System.Drawing.FontStyle]::Bold)
    $fN = New-Object System.Drawing.Font('Arial', 8.0, [System.Drawing.FontStyle]::Regular)
    $fK = New-Object System.Drawing.Font('Consolas', 7.5, [System.Drawing.FontStyle]::Regular)
    $g.DrawString([string]$et.corto, $fC, [System.Drawing.Brushes]::Black, $tx, $qy)
    $rectNom = New-Object System.Drawing.RectangleF($tx, ($qy + 16), $tw, ($h - 32))
    $g.DrawString([string]$et.nombre, $fN, [System.Drawing.Brushes]::Black, $rectNom)
    $g.DrawString([string]$et.codigo, $fK, [System.Drawing.Brushes]::DimGray, $tx, [float]($oy + $h - 14))
    $pen.Dispose(); $fC.Dispose(); $fN.Dispose(); $fK.Dispose()
}

$doc.add_PrintPage({
    param($sender, $e)
    $g = $e.Graphics
    if ($cfg.modo -eq 'ticket') {
        & $dibujarTicket $g $cfg.ticket ([float](12.0 * $mmToUnit)) ([float](14.0 * $mmToUnit))
    } elseif ($cfg.modo -eq 'etiquetas') {
        $col = 0; $row = 0
        $wmm = [float]$cfg.ancho_mm; $hmm = [float]$cfg.alto_mm
        foreach ($et in $cfg.etiquetas) {
            $ox = (12.0 + $col * ($wmm + 6.0)) * $mmToUnit
            $oy = (12.0 + $row * ($hmm + 6.0)) * $mmToUnit
            & $dibujarEtiquetaQR $g $et $ox $oy $wmm $hmm
            $col++
            if ($col -ge 2) { $col = 0; $row++ }
        }
    }
    $e.HasMorePages = $false
})
$doc.Print()
Write-Output $doc.PrinterSettings.PrinterName
"""


def _ejecutar_powershell(payload: dict) -> str:
    if sys.platform != "win32":
        from .transporte import SinImpresora

        raise SinImpresora("La impresión directa de Windows solo funciona en Windows.")
    from .transporte import SinImpresora

    proc = subprocess.run(
        ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", _PS_IMPRIMIR],
        input=json.dumps(payload, ensure_ascii=True),
        text=True,
        encoding="ascii",
        capture_output=True,
        timeout=30,
        check=False,
    )
    if proc.returncode != 0:
        detalle = (proc.stderr or proc.stdout or "Error al imprimir en Windows.").strip()
        raise SinImpresora(f"La impresora de Windows no pudo imprimir: {detalle}")
    return proc.stdout.strip() or "Impresora de Windows"


def imprimir_ticket_windows(
    renglones: list[escpos.Renglon],
    ancho_mm: int,
    impresora: str | None = None,
) -> str:
    """Imprime un ticket formateado a `ancho_mm` en una impresora instalada en Windows."""
    payload = {
        "modo": "ticket",
        "titulo_trabajo": f"Mi Puestito - Ticket {ancho_mm}mm",
        "impresora": impresora or None,
        "ticket": {
            "ancho_mm": ancho_mm,
            "columnas": escpos.columnas(ancho_mm),
            "renglones": [{"texto": r.texto, "estilo": r.estilo} for r in renglones],
        },
    }
    return _ejecutar_powershell(payload)


def imprimir_etiquetas_windows(
    etiquetas: list[tspl.DatosEtiqueta],
    ancho_mm: int = 60,
    alto_mm: int = 30,
    copias: int = 1,
    impresora: str | None = None,
) -> str:
    """Imprime etiquetas QR recortables de puestos/estantes en Windows."""
    lista = []
    for et in etiquetas:
        matriz = codificar_qr(et.codigo)
        for _ in range(copias):
            lista.append(
                {"codigo": et.codigo, "corto": et.corto, "nombre": et.nombre, "matriz": matriz}
            )
    payload = {
        "modo": "etiquetas",
        "titulo_trabajo": "Mi Puestito - Etiquetas QR",
        "impresora": impresora or None,
        "ancho_mm": ancho_mm,
        "alto_mm": alto_mm,
        "etiquetas": lista,
    }
    return _ejecutar_powershell(payload)
