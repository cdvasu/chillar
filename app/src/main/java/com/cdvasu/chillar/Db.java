package com.cdvasu.chillar;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * The app's only storage. Account balances are never stored: they are the sum of the entries,
 * so they cannot drift from the history. Money is whole paise, days are days since 1970.
 */
final class Db extends SQLiteOpenHelper {
    /** Table to columns, key column first. Parents come before the tables that refer to them. */
    private static final Map<String, String[]> TABLES = new LinkedHashMap<>();
    static {
        TABLES.put("meta", new String[]{"k", "v"});
        TABLES.put("pots", new String[]{"id", "name", "amt", "daily", "icon", "pos", "gone"});
        TABLES.put("accounts", new String[]{"id", "name", "pos", "gone"});
        TABLES.put("months", new String[]{"start", "end", "budget"});
        TABLES.put("entries", new String[]{"id", "kind", "amt", "src", "dst", "pot", "note", "day", "made"});
    }

    Db(Context c) { this(c, "chillar.db"); }

    Db(Context c, String name) { super(c, name, null, 1); }

    @Override public void onConfigure(SQLiteDatabase db) { db.setForeignKeyConstraintsEnabled(true); }

    @Override public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE meta(k TEXT PRIMARY KEY NOT NULL, v TEXT NOT NULL)");
        db.execSQL("CREATE TABLE pots(id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL CHECK(name<>''),"
                + " amt INTEGER NOT NULL CHECK(amt>=0), daily INTEGER NOT NULL CHECK(daily IN(0,1)),"
                + " icon TEXT NOT NULL, pos INTEGER NOT NULL, gone INTEGER NOT NULL CHECK(gone IN(0,1)))");
        db.execSQL("CREATE TABLE accounts(id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL CHECK(name<>''),"
                + " pos INTEGER NOT NULL, gone INTEGER NOT NULL CHECK(gone IN(0,1)))");
        db.execSQL("CREATE TABLE months(start INTEGER PRIMARY KEY NOT NULL, \"end\" INTEGER NOT NULL,"
                + " budget INTEGER NOT NULL CHECK(budget>=0), CHECK(\"end\">start))");
        db.execSQL("CREATE TABLE entries(id TEXT PRIMARY KEY NOT NULL, kind TEXT NOT NULL,"
                + " amt INTEGER NOT NULL CHECK(amt>0), src TEXT REFERENCES accounts(id), dst TEXT REFERENCES accounts(id),"
                + " pot TEXT REFERENCES pots(id), note TEXT NOT NULL, day INTEGER NOT NULL, made INTEGER NOT NULL,"
                + " CHECK((kind='spend' AND src IS NOT NULL AND dst IS NULL AND pot IS NOT NULL)"
                + " OR (kind='add' AND src IS NULL AND dst IS NOT NULL AND pot IS NULL)"
                + " OR (kind='move' AND src IS NOT NULL AND dst IS NOT NULL AND src<>dst AND pot IS NULL)))");
        db.execSQL("CREATE INDEX entries_day ON entries(day)");
    }

    @Override public void onUpgrade(SQLiteDatabase db, int from, int to) { }

    /** Everything, as {"meta":[{...}],"pots":[...],...}. */
    synchronized String load() throws JSONException {
        JSONObject out = new JSONObject();
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            for (String t : TABLES.keySet()) {
                JSONArray rows = new JSONArray();
                try (Cursor c = db.query(t, null, null, null, null, null, null)) {
                    while (c.moveToNext()) {
                        JSONObject row = new JSONObject();
                        for (int i = 0; i < c.getColumnCount(); i++) {
                            Object v = c.isNull(i) ? JSONObject.NULL
                                    : c.getType(i) == Cursor.FIELD_TYPE_INTEGER ? (Object) c.getLong(i) : c.getString(i);
                            row.put(c.getColumnName(i), v);
                        }
                        rows.put(row);
                    }
                }
                out.put(t, rows);
            }
            db.setTransactionSuccessful();
        } finally { db.endTransaction(); }
        return out.toString();
    }

    /** Applies [{t,row}|{t,del}] completely or not at all. */
    synchronized void apply(String json) throws JSONException {
        JSONArray ops = new JSONArray(json);
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            for (int i = 0; i < ops.length(); i++) {
                JSONObject op = ops.getJSONObject(i);
                String t = op.getString("t");
                String[] cols = columns(t);
                if (op.has("del")) db.delete(t, name(cols[0]) + "=?", new String[]{op.getString("del")});
                else put(db, t, cols, op.getJSONObject("row"));
            }
            db.setTransactionSuccessful();
        } finally { db.endTransaction(); }
    }

    /** Replaces all data with a backup. A bad backup changes nothing. */
    synchronized void restore(String json) throws JSONException {
        JSONObject all = new JSONObject(json);
        if (all.getJSONArray("months").length() == 0 || all.getJSONArray("accounts").length() == 0
                || all.getJSONArray("pots").length() == 0) throw new JSONException("empty backup");
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            db.delete("entries", null, null);
            for (String t : TABLES.keySet()) {
                db.delete(t, null, null);
                JSONArray rows = all.getJSONArray(t);
                for (int i = 0; i < rows.length(); i++) put(db, t, columns(t), rows.getJSONObject(i));
            }
            db.setTransactionSuccessful();
        } finally { db.endTransaction(); }
    }

    private static String[] columns(String table) throws JSONException {
        String[] cols = TABLES.get(table);
        if (cols == null) throw new JSONException("unknown table");
        return cols;
    }

    private static String name(String col) { return '"' + col + '"'; }

    private static void put(SQLiteDatabase db, String table, String[] cols, JSONObject row) throws JSONException {
        ContentValues v = new ContentValues();
        for (String c : cols) {
            Object o = row.get(c);
            if (o == JSONObject.NULL) v.putNull(name(c));
            else if (o instanceof Number) {
                if (((Number) o).doubleValue() != ((Number) o).longValue()) throw new JSONException(c + " is not whole");
                v.put(name(c), ((Number) o).longValue());
            } else v.put(name(c), o.toString());
        }
        // update first: a replace would delete the row, which entries may point to
        int n = db.update(table, v, name(cols[0]) + "=?", new String[]{row.get(cols[0]).toString()});
        if (n == 0) db.insertOrThrow(table, null, v);
    }
}
