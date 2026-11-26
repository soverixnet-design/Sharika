import {DatabaseSync} from 'node:sqlite';
import {statSync} from 'node:fs';

export function database(path,{readOnly=true}={}){
  if(!statSync(path).isFile())throw Error('Expected an existing SQLite database');
  const sql=new DatabaseSync(path,{readOnly,enableForeignKeyConstraints:true});
  sql.exec('PRAGMA busy_timeout=5000');
  if(!readOnly)sql.exec('PRAGMA journal_mode=WAL');
  const implementations=new WeakMap();
  function prepare(query,params=[]){
    const execute=()=>{
      const stmt=sql.prepare(query);
      if(stmt.columns().length){
        const results=stmt.all(...params);
        return {success:true,results,meta:{changes:0}};
      }
      const info=stmt.run(...params);
      return {success:true,results:[],meta:{changes:info.changes,last_row_id:info.lastInsertRowid}};
    };
    const statement={
      bind:(...values)=>prepare(query,values),async all(){return execute();},async run(){return execute();},
      async first(column){const row=sql.prepare(query).get(...params);return column?row?.[column]??null:row??null;}
    };
    implementations.set(statement,execute);
    return statement;
  }
  return {prepare,close:()=>sql.close(),async batch(statements){
    sql.exec('BEGIN');
    try{const results=statements.map(stmt=>implementations.get(stmt)());sql.exec('COMMIT');return results;}
    catch(error){sql.exec('ROLLBACK');throw error;}
  }};
}
