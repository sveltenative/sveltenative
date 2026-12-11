use crate::Core;
use crate::style::{Display, Position, ReadingFlow};
use crate::tree::{Kind, NodeId};

#[derive(Clone, Copy, PartialEq)]
enum Sort {
    Source,
    Order,
    Rows,
    Columns,
}

pub fn reordered(core: &Core, id: NodeId, children: &mut Vec<NodeId>) {
    let Some(style) = core.style(id) else {
        return;
    };
    let flex = matches!(style.display, Display::Flex | Display::InlineFlex);
    let grid = matches!(style.display, Display::Grid | Display::InlineGrid);
    let sort = match style.reading_flow {
        ReadingFlow::FlexVisual if flex => Sort::Rows,
        ReadingFlow::FlexFlow if flex => Sort::Order,
        ReadingFlow::GridRows if grid => Sort::Rows,
        ReadingFlow::GridColumns if grid => Sort::Columns,
        ReadingFlow::GridOrder if grid => Sort::Order,
        ReadingFlow::SourceOrder
            if flex
                || grid
                || !style.display.is_inline_level() && style.display != Display::Contents =>
        {
            Sort::Source
        }
        _ => return,
    };
    let rtl = style.rtl;
    let tree = core.tree();
    let is_item = |child: NodeId| {
        matches!(tree.node(child).kind, Kind::Element(_))
            && core.style(child).is_some_and(|style| {
                !matches!(style.display, Display::None | Display::Contents)
                    && !matches!(style.position, Position::Absolute | Position::Fixed)
            })
    };
    let (mut items, rest): (Vec<NodeId>, Vec<NodeId>) =
        children.iter().copied().partition(|&child| is_item(child));
    let frame = |child: NodeId| {
        core.render_node(child)
            .filter(|node| node.id == child)
            .map_or([0.0; 4], |node| {
                [
                    node.frame.x,
                    node.frame.y,
                    node.frame.width,
                    node.frame.height,
                ]
            })
    };
    let order = |child: NodeId| core.style(child).map_or(0, |style| style.order);
    match sort {
        Sort::Source => {}
        Sort::Order => items.sort_by_key(|&child| order(child)),
        Sort::Rows | Sort::Columns => {
            let (block, inline) = if sort == Sort::Rows { (1, 0) } else { (0, 1) };
            let reverse = sort == Sort::Rows && rtl;
            items.sort_by(|&a, &b| frame(a)[block].total_cmp(&frame(b)[block]));
            let mut lines: Vec<(f32, Vec<NodeId>)> = Vec::new();
            for item in items.drain(..) {
                let rect = frame(item);
                match lines.last_mut() {
                    Some((end, line)) if rect[block] < *end => {
                        *end = end.max(rect[block] + rect[block + 2]);
                        line.push(item);
                    }
                    _ => lines.push((rect[block] + rect[block + 2], vec![item])),
                }
            }
            for (_, mut line) in lines {
                line.sort_by(|&a, &b| {
                    let (a, b) = (frame(a), frame(b));
                    if reverse {
                        (b[inline] + b[inline + 2]).total_cmp(&(a[inline] + a[inline + 2]))
                    } else {
                        a[inline].total_cmp(&b[inline])
                    }
                });
                items.extend(line);
            }
        }
    }
    items.sort_by_key(|&child| core.style(child).map_or(0, |style| style.reading_order));
    items.extend(rest);
    *children = items;
}
