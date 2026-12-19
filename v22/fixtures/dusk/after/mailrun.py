from renewals import reminder_due


def notice_batch(permits, today):
    batch = []
    for permit in permits:
        end = permit["expires"]
        if reminder_due(end, today):
            template = "final" if end == today else "upcoming"
            batch.append({"to": permit["contact"], "template": template})
    return batch
