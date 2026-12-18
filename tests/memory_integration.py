"""Run via stdin in the app container on a clean CI database."""
from history import engine,Turn,save
from sqlalchemy import text
from memory import Policy,policy,overview,Edit,update,Item,add
with engine.connect() as conn:
    if conn.scalar(text("select count(*) from memories")):
        raise RuntimeError("Run this on the empty CI database only")
    def send(prompt):
        return save(Turn(prompt=prompt,answer='ok',revision=0),conn)
    def notes():
        return overview(conn)['items']
    policy(Policy(policy='manual'),conn)
    send('I prefer short answers')
    assert not notes()
    policy(Policy(policy='strict'),conn)
    source=send('I prefer short answers')
    send('I prefer short answers!')
    assert len(notes())==1 and not notes()[0]['approved']
    first=notes()[0]
    update(first['id'],Edit(content=first['content'],approved=True,revision=1),conn)
    policy(Policy(policy='balanced'),conn)
    send('I prefer detailed answers')
    assert notes()[0]['conflict'] and not notes()[0]['approved']
    send('I prefer practical examples')
    assert sum(m['approved'] for m in notes())==2
    send('I prefer my password to be secret')
    assert len(notes())==3
    conn.execute(text('delete from conversations where id=:key'),{'key':source['id']})
    assert len(notes())==2
    key=add(Item(content='Expiry test'),conn)['id']
    conn.execute(text("update memories set expires_at=now()-interval '1 minute' where id=:key"),{'key':key})
    assert len(notes())==2
    conn.rollback()
    print('Policy, approval, conflict, exact duplicate, sensitive filter, source deletion, expiry passed. Rolled back.')
