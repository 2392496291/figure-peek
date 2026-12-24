#!/usr/bin/env python3
"""Generate public/sample.pdf — a small bilingual lecture handout used to demo and test FigurePeek."""
import math
import pathlib

import fitz

INK = (0.11, 0.098, 0.09)
MUTED = (0.47, 0.44, 0.42)
FAINT = (0.66, 0.64, 0.62)
ACCENT = (0.85, 0.47, 0.02)
AMBER = (0.96, 0.62, 0.04)
AMBER_SOFT = (0.996, 0.949, 0.839)
TEAL = (0.05, 0.46, 0.43)
RED = (0.73, 0.11, 0.11)
BLUE = (0.15, 0.39, 0.92)
LINE = (0.898, 0.886, 0.871)
SOFT = (0.98, 0.98, 0.973)
WHITE = (1, 1, 1)

W, H = 595, 842
M = 56
CW = W - 2 * M


def header(page, idx):
    page.insert_text((M, 32), "ECON 204 · Lecture 07", fontname="hebo", fontsize=8, color=MUTED)
    page.insert_text((W - M - 14, 32), f"{idx:02d}", fontname="helv", fontsize=8, color=MUTED)
    page.draw_line((M, 40), (W - M, 40), color=LINE, width=0.6)


def footer(page, idx):
    page.draw_line((M, H - 40), (W - M, H - 40), color=LINE, width=0.6)
    page.insert_text(
        (M, H - 26),
        "示例讲义 · 点击正文里的图号 / 表号 / 公式号，右侧显示对应内容",
        fontname="china-s",
        fontsize=7.5,
        color=FAINT,
    )
    page.insert_text((W - M - 14, H - 26), str(idx), fontname="helv", fontsize=8, color=MUTED)


def para(page, y, text, x=M, width=CW, size=10.5, leading=16.5, font="helv", color=INK, align=0, gap=7):
    rect = fitz.Rect(x, y, x + width, y + 620)
    rc = page.insert_textbox(
        rect, text, fontname=font, fontsize=size, lineheight=leading / size, color=color, align=align
    )
    used = rect.height - rc if rc >= 0 else rect.height
    return y + used + gap


def heading(page, y, text, size=15):
    page.insert_text((M, y + size), text, fontname="hebo", fontsize=size, color=INK)
    return y + size + 14


def eqn(page, y, text, size=13):
    rect = fitz.Rect(M, y, W - M, y + 60)
    page.insert_textbox(rect, text, fontname="tiro", fontsize=size, color=INK, align=1)
    return y + 38


def arrow(page, p1, p2, color=ACCENT, width=1.6):
    page.draw_line(p1, p2, color=color, width=width)
    ang = math.atan2(p2[1] - p1[1], p2[0] - p1[0])
    for side in (-0.5, 0.5):
        a = ang + math.pi + side
        page.draw_line(p2, (p2[0] + 7 * math.cos(a), p2[1] + 7 * math.sin(a)), color=color, width=width)


def dash_line(page, p1, p2, color=MUTED, width=0.7):
    width_ = 3
    gap = 2.5
    x, y = p1
    dx, dy = p2[0] - x, p2[1] - y
    length = math.hypot(dx, dy)
    if length == 0:
        return
    ux, uy = dx / length, dy / length
    pos = 0.0
    while pos < length:
        end = min(pos + width_, length)
        page.draw_line((x + ux * pos, y + uy * pos), (x + ux * end, y + uy * end), color=color, width=width)
        pos += width_ + gap


# --------------------------------------------------------------------------- #
# Page 1 — cover + references
# --------------------------------------------------------------------------- #
def page1(doc):
    page = doc.new_page(width=W, height=H)
    header(page, 1)
    page.draw_rect(fitz.Rect(56, 62, 92, 67), color=ACCENT, fill=ACCENT)
    page.insert_text((56, 100), "Tax Incidence and Welfare", fontname="hebo", fontsize=24, color=INK)
    page.insert_text((56, 121), "税收归宿、无谓损失与政策比较", fontname="china-s", fontsize=11.5, color=MUTED)
    page.insert_text((56, 141), "Lecture 07  ·  45 min  ·  English handout with Chinese notes", fontname="helv", fontsize=8.5, color=FAINT)

    y = 168
    y = para(
        page,
        y,
        "When a per-unit tax is imposed on a market, the burden is shared between buyers and sellers according to the relative elasticities of demand and supply. As shown in Figure 1, the tax drives a wedge between the price paid by consumers and the price received by producers, and the quantity traded falls below the efficient level.",
    )
    y = para(
        page,
        y,
        "The welfare consequences are summarised in Table 1. For the linear model used in this lecture, the total-surplus decomposition is derived in Eq. (3). You should be able to reproduce both the graphical argument and the algebra before the tutorial.",
    )
    y = para(
        page,
        y,
        "阅读提示：图1画出了单位税带来的价格楔子与无谓损失三角；图2比较了供给曲线移动的三种情形。先看图，再回到公式，会更容易理解。",
        font="china-s",
        size=10.5,
        leading=17,
    )
    y = para(
        page,
        y,
        "A common mistake is to treat the tax as a transfer from consumers to the government without any efficiency cost. In fact, only the rectangle between the two prices is a transfer; the triangle to the right of the reduced quantity is lost surplus that no one receives. This distinction between transfers and deadweight loss is the organising idea of the whole lecture.",
    )
    y = para(
        page,
        y,
        "We also assume that markets are perfectly competitive and that the tax is imposed per unit sold. Under these assumptions the pass-through rate depends only on the relative slopes of the linear demand and supply curves. Section 1 states the result formally; Sections 3 and 4 apply it to supply shifts and to a comparison of policy instruments.",
    )

    # Goal callout
    box = fitz.Rect(M, y + 6, W - M, y + 6 + 86)
    page.draw_rect(box, color=(0.95, 0.85, 0.62), fill=AMBER_SOFT, width=0.8, radius=0.04)
    page.insert_text((box.x0 + 14, box.y0 + 20), "学习目标", fontname="china-s", fontsize=10.5, color=(0.55, 0.31, 0.02))
    page.insert_textbox(
        fitz.Rect(box.x0 + 14, box.y0 + 28, box.x1 - 14, box.y1 - 8),
        "学完这一节，你应该能：① 画出税收楔子并说明它为什么造成数量下降；② 根据弹性判断税负由谁承担；③ 计算无谓损失，并解释它与需求、供给弹性的关系。",
        fontname="china-s",
        fontsize=10,
        lineheight=1.6,
        color=INK,
    )

    footer(page, 1)
    return page


# --------------------------------------------------------------------------- #
# Page 2 — elasticity & equations (1)(2)
# --------------------------------------------------------------------------- #
def page2(doc):
    page = doc.new_page(width=W, height=H)
    header(page, 2)
    y = heading(page, 70, "1  Elasticity and incidence")
    y = para(
        page,
        y,
        "The pass-through rate tells us how much of a tax ends up in the consumer price. With linear demand Qd = a - bP and linear supply Qs = c + dP, the share borne by consumers is determined by the relative elasticities at the original equilibrium:",
    )
    y = eqn(page, y + 4, "t_c / t = E_s / (E_s - E_d)          (1)")
    y = para(
        page,
        y,
        "Two special cases are worth memorising. If demand is perfectly inelastic (E_d = 0), consumers bear the entire tax; if supply is perfectly elastic, the same conclusion holds. Conversely, when supply is perfectly inelastic, producers bear the whole burden.",
    )
    y = para(
        page,
        y,
        "一个容易混淆的点：税负分担由弹性之比决定，而不是由「谁交税」决定。法定纳税人是谁，并不改变最终的价格与数量。",
        font="china-s",
        size=10.5,
        leading=17,
    )
    y = para(
        page,
        y,
        "Figure 1 shows the geometry of the result. The vertical distance between the demand curve and the original supply curve at the new quantity equals the tax per unit. The decrease in quantity generates the deadweight-loss triangle. Table 1 compares this instrument with a price ceiling and a production subsidy.",
    )
    y = para(
        page,
        y,
        "To apply the formula, measure elasticities at the original equilibrium and keep the unit of the tax consistent with the price axis. Small changes in the assumed slope can reverse the ranking of who bears more burden, so always sketch the curves first.",
    )
    y = para(
        page,
        y,
        "进一步地，若供给曲线发生移动，均衡价格与数量会同时变化。图2用三个小图总结了成本上升、技术进步与补贴三种情形；表1则比较了它们与税收、价格上限的效率差异。",
        font="china-s",
        size=10.5,
        leading=17,
    )
    y = eqn(page, y + 4, "t_p / t = - E_d / (E_s - E_d)          (2)")
    y = para(
        page,
        y,
        "Check your understanding: if demand is unit-elastic and supply is perfectly elastic, how much of a 6-unit tax appears in the consumer price? Sketch Figure 1 for this case and label the DWL triangle.",
        font="helv",
        size=10,
        color=MUTED,
    )
    footer(page, 2)
    return page


# --------------------------------------------------------------------------- #
# Page 3 — Figure 1 (vector chart)
# --------------------------------------------------------------------------- #
def draw_axes(page, x0, y0, x1, y1):
    page.draw_line((x0, y1), (x0, y0), color=INK, width=1.1)
    page.draw_line((x0, y0), (x1, y0), color=INK, width=1.1)
    # little arrow heads
    page.draw_line((x0, y1), (x0 - 3, y1 + 7), color=INK, width=1.1)
    page.draw_line((x0, y1), (x0 + 3, y1 + 7), color=INK, width=1.1)
    page.draw_line((x1, y0), (x1 - 7, y0 - 3), color=INK, width=1.1)
    page.draw_line((x1, y0), (x1 - 7, y0 + 3), color=INK, width=1.1)


def page3(doc):
    page = doc.new_page(width=W, height=H)
    header(page, 3)
    y = heading(page, 70, "2  Graphical analysis")

    # Chart frame
    frame = fitz.Rect(M, y, W - M, y + 360)
    page.draw_rect(frame, color=LINE, fill=SOFT, width=0.8, radius=0.03)
    page.insert_text((frame.x0 + 18, frame.y0 + 26), "Per-unit tax: wedge and deadweight loss", fontname="hebo", fontsize=10.5, color=INK)

    ax_l, ax_b, ax_t, ax_r = 130, frame.y1 - 44, frame.y0 + 58, frame.x1 - 26
    eq_x, eq_y, slope = 330, 286, 0.7
    d_y = lambda x: eq_y + slope * (x - eq_x)
    s_y = lambda x: eq_y - slope * (x - eq_x)
    shift = 58
    s2_y = lambda x: s_y(x) - shift
    x2 = eq_x - shift / (2 * slope)
    y_d2, y_s2 = d_y(x2), s_y(x2)

    # DWL triangle
    shape = page.new_shape()
    shape.draw_polyline([(x2, y_d2), (eq_x, eq_y), (x2, y_s2)])
    shape.finish(color=None, fill=AMBER, fill_opacity=0.38, closePath=True)
    shape.commit()

    # axes
    draw_axes(page, ax_l, ax_b, ax_r, ax_t)
    page.insert_text((ax_l + 6, ax_t - 8), "Price", fontname="helv", fontsize=8.5, color=MUTED)
    page.insert_text((ax_r - 52, ax_b + 18), "Quantity", fontname="helv", fontsize=8.5, color=MUTED)

    # curves
    xl, xr = 160, ax_r - 22
    page.draw_line((xl, d_y(xl)), (xr, d_y(xr)), color=RED, width=1.7)
    page.draw_line((xl, s_y(xl)), (xr, s_y(xr)), color=TEAL, width=1.7)
    page.draw_line((xl, s2_y(xl)), (xr, s2_y(xr)), color=BLUE, width=1.5, dashes="[4 3] 0")
    page.insert_text((xr + 4, d_y(xr) + 3), "D", fontname="hebo", fontsize=9, color=RED)
    page.insert_text((xr + 4, s_y(xr) + 3), "S", fontname="hebo", fontsize=9, color=TEAL)
    page.insert_text((xr - 40, s2_y(xr) - 6), "S + tax", fontname="hebo", fontsize=8.5, color=BLUE)

    # dashed guides
    dash_line(page, (x2, y_s2), (x2, ax_b))
    dash_line(page, (x2, y_d2), (ax_l, y_d2))
    dash_line(page, (eq_x, eq_y), (eq_x, ax_b))
    dash_line(page, (eq_x, eq_y), (ax_l, eq_y))
    # tax wedge
    page.draw_line((x2, y_d2), (x2, y_s2), color=ACCENT, width=2.4)
    page.insert_text((x2 - 26, (y_d2 + y_s2) / 2 + 3), "tax", fontname="hebo", fontsize=8.5, color=ACCENT)
    page.insert_text((x2 - 9, ax_b + 15), "Q2", fontname="helv", fontsize=8, color=MUTED)
    page.insert_text((eq_x - 7, ax_b + 15), "Q*", fontname="helv", fontsize=8, color=MUTED)
    page.insert_text((ax_l - 28, y_d2 + 3), "P_b", fontname="helv", fontsize=8, color=MUTED)
    page.insert_text((ax_l - 28, y_s2 + 3), "P_s", fontname="helv", fontsize=8, color=MUTED)
    page.insert_text((ax_l - 28, eq_y + 3), "P*", fontname="helv", fontsize=8, color=MUTED)
    page.insert_text((296, 294), "DWL", fontname="hebo", fontsize=8.5, color=(0.55, 0.31, 0.02))

    y = frame.y1 + 22
    caption = "Figure 1: Demand, supply, and the welfare effects of a per-unit tax."
    page.insert_text((M, y), caption, fontname="hebo", fontsize=10, color=INK)
    y += 22
    y = para(
        page,
        y,
        "In Figure 1, the tax shifts the supply curve upward by the amount of the tax. The equilibrium quantity falls from the intersection of D and S to the intersection of D and S + tax. The shaded triangle is the deadweight loss: the value of the trades that no longer happen.",
    )
    for bullet in (
        "The tax wedge is the vertical distance between the demand curve and the original supply curve at the new quantity.",
        "The rectangle between the old and new prices is a transfer to the government, not a loss to society.",
        "Total surplus falls by the deadweight loss relative to the no-tax benchmark.",
    ):
        y = para(page, y, "-  " + bullet, x=M + 6, width=CW - 6, size=10, leading=16)
    y = para(
        page,
        y,
        "记住这张图：矩形是转移，三角形才是无谓损失。考试中常考的是三角形面积随弹性变化的方向。",
        font="china-s",
        size=10.5,
        leading=17,
    )
    y = para(
        page,
        y,
        "Try it: draw the same picture for a perfectly inelastic demand curve. What happens to the DWL triangle, and who bears the tax?",
        size=10,
        color=MUTED,
    )
    footer(page, 3)
    return page


# --------------------------------------------------------------------------- #
# Page 4 — Figure 2 (three supply-shift panels, Chinese caption)
# --------------------------------------------------------------------------- #
def page4(doc):
    page = doc.new_page(width=W, height=H)
    header(page, 4)
    y = heading(page, 70, "3  Shifts in supply")

    panel_w, panel_h, gap = 154, 188, 10.5
    top = y
    panels = [
        ("A.", "投入成本上升", "Input cost rises", "up"),
        ("B.", "技术进步", "Technology improves", "down"),
        ("C.", "政府补贴", "Per-unit subsidy", "down"),
    ]
    for i, (letter, cn, en, direction) in enumerate(panels):
        x0 = M + i * (panel_w + gap)
        x1 = x0 + panel_w
        box = fitz.Rect(x0, top, x1, top + panel_h)
        page.draw_rect(box, color=LINE, fill=SOFT, width=0.7, radius=0.04)
        page.insert_text((x0 + 10, top + 20), letter, fontname="hebo", fontsize=9.5, color=ACCENT)
        page.insert_text((x0 + 24, top + 20), cn, fontname="china-s", fontsize=9.5, color=INK)
        page.insert_text((x0 + 10, top + 33), en, fontname="helv", fontsize=7.5, color=MUTED)

        ax_l, ax_b, ax_t, ax_r = x0 + 22, top + panel_h - 26, top + 50, x1 - 14
        page.draw_line((ax_l, ax_b), (ax_l, ax_t), color=INK, width=0.9)
        page.draw_line((ax_l, ax_b), (ax_r, ax_b), color=INK, width=0.9)
        cx, cy, sl = (ax_l + ax_r) / 2, (ax_t + ax_b) / 2 + 6, 0.75
        half = (ax_r - ax_l) / 2 - 8
        # base supply curve
        page.draw_line((cx - half, cy + sl * half), (cx + half, cy - sl * half), color=TEAL, width=1.5)
        shift_px = 22 if direction == "up" else -22
        page.draw_line(
            (cx - half, cy + sl * half + shift_px), (cx + half, cy - sl * half + shift_px), color=BLUE, width=1.4, dashes="[4 3] 0"
        )
        page.insert_text((cx + half + 2, cy - sl * half + 4), "S", fontname="hebo", fontsize=7.5, color=TEAL)
        page.insert_text(
            (cx + half + 2, cy - sl * half + shift_px + 4), "S'", fontname="hebo", fontsize=7.5, color=BLUE
        )
        if direction == "up":
            arrow(page, (cx - 6, cy + 14), (cx - 6, cy - 12), ACCENT, 1.4)
        else:
            arrow(page, (cx - 6, cy - 8), (cx - 6, cy + 16), ACCENT, 1.4)

    y = top + panel_h + 20
    caption = "图 2：供给曲线移动的三种情形：投入成本上升、技术进步与政府补贴。"
    page.insert_text((M, y), caption, fontname="china-s", fontsize=10, color=INK)
    y += 22
    y = para(
        page,
        y,
        "A change in any determinant of supply other than the good's own price shifts the whole supply curve. An increase in input prices raises marginal cost and shifts supply upward (Panel A). A cost-saving technology or a per-unit subsidy lowers marginal cost and shifts supply downward (Panels B and C).",
    )
    y = para(
        page,
        y,
        "如图2所示，供给向右移动时，均衡价格下降、均衡数量上升；对于税收楔子而言，这会让消费者承担的比例发生变化。",
        font="china-s",
        size=10.5,
        leading=17,
    )
    y = para(
        page,
        y,
        "Be careful to distinguish a movement along the supply curve (caused by a change in the good's own price) from a shift of the curve (caused by a change in costs, technology, expectations, or the number of sellers).",
    )
    y = para(
        page,
        y,
        "图2中三幅小图都是「整条曲线移动」，价格和数量是移动之后的新均衡结果。可以把每条新曲线与需求曲线的交点与原来的均衡点比较，从而判断价格与数量的变化方向。",
        font="china-s",
        size=10.5,
        leading=17,
    )
    footer(page, 4)
    return page


# --------------------------------------------------------------------------- #
# Page 5 — Table 1 (caption above) + equation (3) + link target for Table 1
# --------------------------------------------------------------------------- #
def page5(doc):
    page = doc.new_page(width=W, height=H)
    header(page, 5)
    y = heading(page, 70, "4  Comparing policy instruments")

    caption = "Table 1. Welfare effects of selected policy instruments and their incidence."
    page.insert_text((M, y + 2), caption, fontname="hebo", fontsize=10, color=INK)
    table_top = y + 12
    col_widths = [170, 100, 95, 118]
    row_h = 26
    header_h = 28
    rows = [
        ["Instrument", "Efficiency loss", "Who bears it", "Main distortion"],
        ["Per-unit tax", "Moderate", "Shared", "DWL triangle"],
        ["Price ceiling", "High", "Consumers", "Shortage"],
        ["Production subsidy", "Low", "Producers", "Tax cost"],
    ]
    xs = [M]
    for w in col_widths:
        xs.append(xs[-1] + w)
    table_bottom = table_top + header_h + row_h * (len(rows) - 1)
    # header
    page.draw_rect(fitz.Rect(M, table_top, W - M, table_top + header_h), color=INK, fill=INK, width=0.6)
    for c, text in enumerate(rows[0]):
        page.insert_text((xs[c] + 8, table_top + 18), text, fontname="hebo", fontsize=8.5, color=WHITE)
    for r in range(1, len(rows)):
        ry = table_top + header_h + (r - 1) * row_h
        if r % 2 == 0:
            page.draw_rect(fitz.Rect(M, ry, W - M, ry + row_h), color=None, fill=SOFT, width=0)
        for c, text in enumerate(rows[r]):
            page.insert_text((xs[c] + 8, ry + 17), text, fontname="helv", fontsize=8.5, color=INK)
    # grid
    for ry in [table_top, table_top + header_h] + [table_top + header_h + r * row_h for r in range(1, len(rows))]:
        page.draw_line((M, ry), (W - M, ry), color=LINE, width=0.6)
    for x in xs[1:-1]:
        page.draw_line((x, table_top), (x, table_bottom), color=LINE, width=0.6)
    page.draw_rect(fitz.Rect(M, table_top, W - M, table_bottom), color=LINE, width=0.7)

    y = table_bottom + 22
    y = para(
        page,
        y,
        "The table compares three instruments that are often discussed as substitutes. A per-unit tax raises revenue but creates a deadweight loss; a binding price ceiling transfers surplus to consumers at the cost of a shortage and lost trades; a production subsidy lowers the price for consumers but requires tax revenue and can encourage inefficient entry.",
    )
    y = para(
        page,
        y,
        "The total-surplus decomposition used throughout the appendix is:",
    )
    y = eqn(page, y + 4, "TS = CS + PS - DWL          (3)")
    y = para(
        page,
        y,
        "The decomposition in Eq. (3) is an identity for the linear model once CS and PS are measured relative to the no-tax benchmark. When you evaluate a policy, compute each term separately, then check that the change in TS equals minus the deadweight loss.",
    )
    y = para(
        page,
        y,
        "提示：计算无谓损失时，先找新的交易量，再找需求曲线与原始供给曲线在这个数量上的垂直距离（即单位税），两者与税率构成的三角形面积就是DWL；不要把它和矩形转移量混在一起。",
        font="china-s",
        size=10.5,
        leading=17,
    )
    footer(page, 5)
    return page


# --------------------------------------------------------------------------- #
# Page 6 — Appendix / practice questions
# --------------------------------------------------------------------------- #
def page6(doc):
    page = doc.new_page(width=W, height=H)
    header(page, 6)
    y = heading(page, 70, "Appendix · Practice")
    y = para(
        page,
        y,
        "Work through the following questions before the tutorial. Where a question points to a figure, table, or equation, try to answer from the cited item first and then check the text.",
    )
    questions = [
        ("1.  Using Figure 1, identify the area that represents the deadweight loss. Explain why the rectangle between P_b and P_s is not part of it.", "helv"),
        ("二、参照图2，说明投入成本上升对均衡价格和均衡数量的影响，并用「移动」而不是「沿着曲线移动」来描述。", "china-s"),
        ("三、根据公式（3），若消费者剩余下降20、生产者剩余下降14，而无谓损失为12，总剩余变化是多少？", "china-s"),
        ("四、表1中哪一种政策工具的无谓损失最小？它的主要成本以什么形式出现？", "china-s"),
        ("五、（选做）假设需求完全无弹性，重画图1并标出税负由谁承担；再说明图2中供给右移时消费者价格会怎样变化。", "china-s"),
        ("六、（讨论）若政府把税收用于一次性的转移支付，这个矩形转移对总福利是否构成额外损失？请结合表1的「效率损失」一栏说明。", "china-s"),
    ]
    for text, font in questions:
        y = para(page, y, text, font=font, size=10.5, leading=18, gap=10)
        if font == "helv":
            y = para(
                page,
                y,
                "Hint: shade the triangle and label its three vertices with the prices and the new quantity.",
                size=9.5,
                color=MUTED,
                leading=15,
                x=M + 18,
                width=CW - 18,
                gap=14,
            )
    y += 6
    box = fitz.Rect(M, y, W - M, y + 96)
    page.draw_rect(box, color=LINE, fill=SOFT, width=0.8, radius=0.04)
    page.insert_text((box.x0 + 14, box.y0 + 22), "Using this handout", fontname="hebo", fontsize=10, color=INK)
    page.insert_textbox(
        fitz.Rect(box.x0 + 14, box.y0 + 30, box.x1 - 14, box.y1 - 8),
        "This sample was generated for FigurePeek. Click any highlighted reference in the text - for example Figure 1 on this page, or Table 1 on page 1 - to pin the corresponding figure, table or equation on the right without leaving the paragraph.",
        fontname="helv",
        fontsize=9,
        lineheight=1.5,
        color=MUTED,
    )
    footer(page, 6)
    return page


def main():
    doc = fitz.open()
    page1(doc)
    page2(doc)
    page3(doc)
    page4(doc)
    page5(doc)
    page6(doc)

    # Internal link on page 1: "Table 1" -> page 5 (index 4). Tests the PDF-link path.
    p1 = doc[0]
    hits = p1.search_for("Table 1")
    if hits:
        r = fitz.Rect(hits[0]) + (-4, -4, 4, 4)
        p1.insert_link({"kind": fitz.LINK_GOTO, "from": r, "page": 4, "to": fitz.Point(70, 80), "zoom": 0})
    else:
        print("WARNING: could not find 'Table 1' on page 1 for link annotation")

    out = pathlib.Path(__file__).resolve().parent.parent / "public" / "sample.pdf"
    out.parent.mkdir(parents=True, exist_ok=True)
    doc.save(out, garbage=3, deflate=True)
    print(f"wrote {out} ({out.stat().st_size} bytes, {doc.page_count} pages)")
    for i, p in enumerate(doc):
        print(f"page {i+1}: {len(p.get_text('blocks'))} blocks, {len(p.get_links())} links")


if __name__ == "__main__":
    main()
