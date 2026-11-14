package store

import "testing"

func TestRebindPostgres(t *testing.T) {
	s := &Store{pg: true, nowExpr: "NOW()"}
	got := s.q(`SELECT * FROM x WHERE a=? AND b=? AND note='why?' AND c=?`)
	want := `SELECT * FROM x WHERE a=$1 AND b=$2 AND note='why?' AND c=$3`
	if got != want {
		t.Fatalf("rebind:\n got %s\nwant %s", got, want)
	}
}

func TestRebindNow(t *testing.T) {
	s := &Store{pg: true, nowExpr: "NOW()"}
	got := s.q(`INSERT INTO t(a,b) VALUES(?,@NOW)`)
	if got != `INSERT INTO t(a,b) VALUES($1,NOW())` {
		t.Fatalf("got %s", got)
	}
}

func TestRebindSqlitePassthrough(t *testing.T) {
	s := &Store{nowExpr: "NOW()"}
	in := `UPDATE t SET a=?, b=? WHERE c=?`
	if got := s.q(in); got != in {
		t.Fatalf("sqlite query should pass through, got %s", got)
	}
}
