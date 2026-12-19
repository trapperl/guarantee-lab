from workorders import dispatch_order


def issue_next(intake_export, technician):
    queue = dispatch_order(intake_export)
    if not queue:
        return None
    return {"assigned_to": technician, "work_order": queue[0]}
