-- 021: Muruatetu [2017] was narrowed by the 2021 directions (confined to murder sentencing), not overruled.
UPDATE citation_graph_edges
   SET relation = 'narrowed'
 WHERE from_node_id = 'muruatetu-2021' AND to_node_id = 'muruatetu' AND relation = 'overruled';

UPDATE citation_graph_nodes
   SET treatment_status = 'distinguished'
 WHERE id = 'muruatetu' AND treatment_status = 'overruled';
