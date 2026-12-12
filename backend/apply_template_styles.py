import sys
from copy import copy
import openpyxl

def copy_cell_style(src, dst):
    if not src or not dst or not src.has_style:
        return
    dst.font = copy(src.font)
    dst.fill = copy(src.fill)
    dst.border = copy(src.border)
    dst.alignment = copy(src.alignment)
    dst.number_format = src.number_format
    dst.protection = copy(src.protection)

def apply_styles(template_path, output_path):
    tpl_wb = openpyxl.load_workbook(template_path)
    out_wb = openpyxl.load_workbook(output_path)
    for sheet_name in out_wb.sheetnames:
        if sheet_name not in tpl_wb.sheetnames:
            continue
        tpl_ws = tpl_wb[sheet_name]
        out_ws = out_wb[sheet_name]
        tpl_max_r = tpl_ws.max_row or 1
        tpl_max_c = tpl_ws.max_column or 1
        out_max_r = min(out_ws.max_row or tpl_max_r, tpl_max_r)
        out_max_c = min(out_ws.max_column or tpl_max_c, tpl_max_c)
        for col_letter, dim in tpl_ws.column_dimensions.items():
            if dim.width is not None:
                out_ws.column_dimensions[col_letter].width = dim.width
            out_ws.column_dimensions[col_letter].hidden = dim.hidden
        for row_idx, dim in tpl_ws.row_dimensions.items():
            if dim.height is not None:
                out_ws.row_dimensions[row_idx].height = dim.height
            out_ws.row_dimensions[row_idx].hidden = dim.hidden
        for r in range(1, out_max_r + 1):
            for c in range(1, out_max_c + 1):
                copy_cell_style(tpl_ws.cell(row=r, column=c), out_ws.cell(row=r, column=c))
        for merged_range in tpl_ws.merged_cells.ranges:
            try:
                out_ws.merge_cells(str(merged_range))
            except Exception:
                pass
    out_wb.save(output_path)

if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python apply_template_styles.py <template_path> <output_path>")
        sys.exit(1)
    apply_styles(sys.argv[1], sys.argv[2])
