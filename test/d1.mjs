import { DatabaseSync } from "node:sqlite";
class Stmt { constructor(db,sql,args=[]){this.db=db;this.sql=sql;this.args=args}
  bind(...a){return new Stmt(this.db,this.sql,a)}
  _p(){return this.db.prepare(this.sql)}
  async first(col){const r=this._p().get(...this.args);return r?(col?r[col]:{...r}):null}
  async all(){return {results:this._p().all(...this.args).map(r=>({...r})),success:true,meta:{}}}
  async run(){const r=this._p().run(...this.args);return {success:true,meta:{changes:Number(r.changes),last_row_id:Number(r.lastInsertRowid)}}}
}
export function makeD1(schema){const db=new DatabaseSync(":memory:");db.exec(schema);
  return {prepare:(s)=>new Stmt(db,s),async batch(st){db.exec("BEGIN");try{const o=[];for(const s of st)o.push(await s.run());db.exec("COMMIT");return o}catch(e){db.exec("ROLLBACK");throw e}},exec:async s=>db.exec(s)}}
